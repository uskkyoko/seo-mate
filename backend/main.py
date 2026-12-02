import json
from fastapi import FastAPI, HTTPException, Request, Depends
from fastapi.responses import JSONResponse
from fastapi.middleware.cors import CORSMiddleware
from typing import Optional, Annotated, List
import os
import requests
from datetime import datetime
from pathlib import Path
from dotenv import load_dotenv, find_dotenv
from pydantic import BaseModel, Field, HttpUrl
import logging
from slowapi import Limiter, _rate_limit_exceeded_handler
from slowapi.util import get_remote_address
from slowapi.errors import RateLimitExceeded

# --- DATABASE IMPORTS ---
from sqlalchemy import select
from sqlalchemy.orm import Session
from models import Base, User, Generation
from database import get_db, engine

# --- AI IMPORTS ---
from langchain_openai import ChatOpenAI
from langchain_core.messages import SystemMessage, HumanMessage

# Load env variables
my_env = find_dotenv()
load_dotenv(my_env)

# --- CONFIGURATION ---
MY_API_KEY = os.getenv("MY_API_KEY")

GUMROAD_PRODUCT_PERMALINK = os.getenv("GUMROAD_PRODUCT_PERMALINK")
GUMROAD_PRODUCT_ID = os.getenv("GUMROAD_PRODUCT_ID", "")  # From product Content page → License Key module

# CORS Configuration
ALLOWED_ORIGINS_RAW = os.getenv("ALLOWED_ORIGINS", "")
if not ALLOWED_ORIGINS_RAW:
    ALLOWED_ORIGINS = ["*"]  # Allow all in dev
else:
    ALLOWED_ORIGINS = [origin.strip() for origin in ALLOWED_ORIGINS_RAW.split(",")]


# --- LOGGING SETUP ---
log_dir = Path(__file__).parent / "logs"
log_dir.mkdir(exist_ok=True)

logging.basicConfig(
    level=logging.INFO,
    format='%(asctime)s - %(name)s - %(levelname)s - %(message)s',
    handlers=[
        logging.FileHandler(log_dir / 'app.log'),
        logging.StreamHandler()
    ]
)
logger = logging.getLogger(__name__)

# --- DATABASE INIT ---
Database = Annotated[Session, Depends(get_db)]

# --- CREDIT SYSTEM ---
FREE_CREDITS = 5
CREDITS_PER_PURCHASE = 1000

# --- PROMPT LOADER ---
def load_prompt(filename: str) -> str:
    prompt_path = Path(__file__).parent / "prompts" / filename
    if not prompt_path.exists():
        return ""
    with open(prompt_path, 'r', encoding='utf-8') as f:
        return f.read().strip()

SYSTEM_PROMPT = load_prompt("seo_generation.txt")

# --- APP SETUP ---
app = FastAPI(title="SEO Asset Generator API")

# --- RATE LIMITING ---
limiter = Limiter(key_func=get_remote_address)
app.state.limiter = limiter
app.add_exception_handler(RateLimitExceeded, _rate_limit_exceeded_handler)

app.add_middleware(
    CORSMiddleware,
    allow_origins=ALLOWED_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


# --- DATA MODELS ---
class GoogleAuthRequest(BaseModel):
    access_token: str

class UserResponse(BaseModel):
    user_id: str
    email: Optional[str] = None
    name: Optional[str] = None
    picture: Optional[str] = None
    credits: int

class SeoRequest(BaseModel):
    user_id: str = Field(..., min_length=1, max_length=200)
    image_url: Optional[HttpUrl] = None
    page_title: Optional[str] = Field(None, max_length=500)
    page_url: Optional[HttpUrl] = None
    keywords: List[str] = Field(default_factory=list, max_items=50)

    include_title: bool = False
    include_description: bool = False
    include_tags: bool = False
    include_alt_text: bool = False
    include_file_name: bool = False
    tag_count: int = Field(5, ge=1, le=30)

class SeoResponse(BaseModel):
    meta_title: Optional[str] = None
    meta_description: Optional[str] = None
    alt_text: Optional[str] = None
    file_name: Optional[str] = None
    tags: List[str] = Field(default_factory=list)
    remaining_credits: int = 0

class LicenseVerifyRequest(BaseModel):
    user_id: str = Field(..., min_length=1, max_length=200)
    license_key: str = Field(..., min_length=1, max_length=100)

class HistoryEntry(BaseModel):
    id: int
    created_at: str
    image_url: Optional[str]
    meta_title: Optional[str]
    meta_description: Optional[str]
    alt_text: Optional[str]
    file_name: Optional[str]
    tags: List[str]


# --- HELPER: CREDIT SYSTEM ---
def check_credits(user_id: str, db: Session) -> int:
    try:
        user = db.scalar(select(User).where(User.id == user_id))

        if not user:
            user = User(id=user_id, credits=FREE_CREDITS)
            db.add(user)
            db.commit()
            db.refresh(user)
            logger.info(f"Created new user {user_id} with {FREE_CREDITS} free credits")

        if user.credits <= 0:
            raise HTTPException(
                status_code=403,
                detail=f"No credits remaining. Purchase more credits to continue."
            )

        return user.credits
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Error checking credits for user {user_id}: {e}", exc_info=True)
        raise HTTPException(status_code=500, detail="Failed to check credits. Please try again.")


def decrement_credits(user_id: str, db: Session) -> int:
    try:
        user = db.scalar(
            select(User).where(User.id == user_id).with_for_update()
        )

        if not user:
            user = User(id=user_id, credits=FREE_CREDITS)
            db.add(user)
            db.flush()
            db.refresh(user)

        if user.credits <= 0:
            db.rollback()
            raise HTTPException(
                status_code=403,
                detail=f"No credits remaining. Purchase more credits to continue."
            )

        old_credits = user.credits
        user.credits -= 1
        db.commit()
        db.refresh(user)

        logger.info(f"Credits decremented for {user_id}: {old_credits} -> {user.credits}")
        return user.credits
    except HTTPException:
        raise
    except Exception as e:
        db.rollback()
        logger.error(f"Error decrementing credits for {user_id}: {e}", exc_info=True)
        raise HTTPException(status_code=500, detail="Failed to update credits. Please try again.")


# --- ENDPOINT: HEALTH CHECK ---
@app.api_route("/health", methods=["GET", "HEAD"], response_class=JSONResponse)
def health_check():
    return {"status": "ok"}


# --- ENDPOINT: LICENSE KEY VERIFICATION ---
@app.post("/api/license/verify")
@limiter.limit("10/minute")
def verify_license(payload: LicenseVerifyRequest, db: Database, request: Request):
    """
    Verifies a Gumroad license key and adds credits to the user's account.
    Uses Gumroad's /v2/licenses/verify API.
    Keys can only be redeemed once (uses == 0 before this call).
    """
    if not GUMROAD_PRODUCT_ID:
        raise HTTPException(status_code=503, detail="License verification is not configured.")

    try:
        gumroad_resp = requests.post(
            "https://api.gumroad.com/v2/licenses/verify",
            data={
                "product_id": GUMROAD_PRODUCT_ID,
                "license_key": payload.license_key.strip(),
                "increment_uses_count": "true"
            },
            timeout=10
        )
    except requests.RequestException as e:
        logger.error(f"Gumroad API request failed: {e}")
        raise HTTPException(status_code=502, detail="Could not reach Gumroad. Please try again.")

    # Gumroad returns 404 when the key doesn't exist
    if gumroad_resp.status_code == 404:
        raise HTTPException(status_code=400, detail="License key not found.")

    if not gumroad_resp.ok:
        raise HTTPException(status_code=400, detail="License key verification failed.")

    data = gumroad_resp.json()

    if not data.get("success"):
        raise HTTPException(status_code=400, detail=data.get("message", "Invalid license key."))

    purchase = data.get("purchase", {})

    # Reject refunded or chargebacked purchases
    if purchase.get("refunded") or purchase.get("chargebacked"):
        raise HTTPException(status_code=400, detail="This purchase has been refunded and cannot be redeemed.")

    # uses is the count AFTER this call incremented it.
    # 1 = first redemption (valid). >1 = already redeemed before.
    uses = data.get("uses", 1)
    if uses > 1:
        raise HTTPException(status_code=409, detail="This license key has already been redeemed.")

    # Key is valid — find or create user, add credits
    user = db.scalar(select(User).where(User.id == payload.user_id))

    if not user:
        user = User(id=payload.user_id, credits=FREE_CREDITS)
        db.add(user)
        db.flush()

    old_credits = user.credits
    user.credits += CREDITS_PER_PURCHASE
    user.gumroad_sale_id = purchase.get("sale_id") or payload.license_key

    db.commit()
    db.refresh(user)

    logger.info(f"License redeemed for user {payload.user_id}: {old_credits} -> {user.credits} credits")

    return {
        "status": "success",
        "credits_added": CREDITS_PER_PURCHASE,
        "new_credits": user.credits
    }


# --- ENDPOINT: GOOGLE AUTH ---
@app.post("/api/auth/google", response_model=UserResponse)
@limiter.limit("30/minute")
def google_auth(payload: GoogleAuthRequest, db: Database, request: Request):
    """
    Validates a Google OAuth access token, creates or updates the user record,
    and returns user info + credit balance.
    """
    google_resp = requests.get(
        "https://www.googleapis.com/oauth2/v1/userinfo",
        headers={"Authorization": f"Bearer {payload.access_token}"},
        timeout=10
    )

    if not google_resp.ok:
        logger.warning(f"Google token validation failed: {google_resp.status_code}")
        raise HTTPException(status_code=401, detail="Invalid or expired Google token.")

    google_data = google_resp.json()
    google_sub = google_data.get("id")
    email = google_data.get("email")
    name = google_data.get("name")
    picture = google_data.get("picture")

    if not google_sub:
        raise HTTPException(status_code=401, detail="Could not retrieve user ID from Google.")

    user = db.scalar(select(User).where(User.id == google_sub))

    if user:
        user.last_login = datetime.utcnow()
        if email:
            user.email = email
        if name:
            user.name = name
        if picture:
            user.picture = picture
        db.commit()
        db.refresh(user)
        logger.info(f"User logged in: {google_sub} ({email}), credits: {user.credits}")
    else:
        user = User(
            id=google_sub,
            email=email,
            name=name,
            picture=picture,
            credits=FREE_CREDITS,
            last_login=datetime.utcnow()
        )
        db.add(user)
        db.commit()
        db.refresh(user)
        logger.info(f"New user created: {google_sub} ({email}) with {FREE_CREDITS} credits")

    return UserResponse(
        user_id=user.id,
        email=user.email,
        name=user.name,
        picture=user.picture,
        credits=user.credits
    )


# --- ENDPOINT: GET CREDITS ---
@app.get("/api/credits/{user_id}")
@limiter.limit("60/minute")
def get_credits(user_id: str, db: Database, request: Request):
    user = db.scalar(select(User).where(User.id == user_id))
    if not user:
        return {"credits": FREE_CREDITS}
    return {"credits": user.credits}


# --- ENDPOINT: GENERATION HISTORY ---
@app.get("/api/history/{user_id}")
@limiter.limit("60/minute")
def get_history(user_id: str, db: Database, request: Request):
    """Returns the 3 most recent generations for a user."""
    user = db.scalar(select(User).where(User.id == user_id))
    if not user:
        return {"generations": []}

    generations = db.scalars(
        select(Generation)
        .where(Generation.user_id == user_id)
        .order_by(Generation.created_at.desc())
        .limit(3)
    ).all()

    return {
        "generations": [
            HistoryEntry(
                id=g.id,
                created_at=g.created_at.isoformat(),
                image_url=g.image_url,
                meta_title=g.meta_title,
                meta_description=g.meta_description,
                alt_text=g.alt_text,
                file_name=g.file_name,
                tags=g.tags_as_list()
            )
            for g in generations
        ]
    }


# --- ENDPOINT: GENERATE SEO ---
@app.post("/api/seo/generate", response_model=SeoResponse)
@limiter.limit("30/minute")
def generate_seo_assets(payload: SeoRequest, db: Database, request: Request):
    if not MY_API_KEY:
        raise HTTPException(status_code=503, detail="MY_API_KEY is not configured.")
    
    logger.info(f"Generating SEO assets for user {payload.user_id}")

    # Step 1: Check credits — fail early
    try:
        current_credits = check_credits(payload.user_id, db)
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Failed to check credits for {payload.user_id}: {e}", exc_info=True)
        raise HTTPException(status_code=500, detail="Failed to check credits. Please try again.")

    # Step 2: Validate at least one asset selected
    if not any([
        payload.include_title, payload.include_description, payload.include_tags,
        payload.include_alt_text, payload.include_file_name
    ]):
        raise HTTPException(status_code=400, detail="Select at least one asset.")

    # Step 3: AI generation (credits NOT deducted yet)
    llm = ChatOpenAI(api_key=MY_API_KEY, model="gpt-4o-mini", temperature=0.5)
    structured_llm = llm.with_structured_output(SeoResponse)

    system_instruction = SYSTEM_PROMPT or "You are an expert SEO specialist."
    text_context = build_text_context(payload)

    content_blocks = [{"type": "text", "text": text_context}]
    if payload.image_url:
        content_blocks.append({"type": "image_url", "image_url": {"url": str(payload.image_url)}})

    messages = [SystemMessage(content=system_instruction), HumanMessage(content=content_blocks)]

    try:
        result = structured_llm.invoke(messages)
    except Exception as exc:
        logger.error(f"AI generation failed for {payload.user_id}: {exc}", exc_info=True)
        raise HTTPException(status_code=502, detail=f"AI Generation failed: {str(exc)}")

    # Step 4: Decrement credits AFTER successful generation
    try:
        remaining_credits = decrement_credits(payload.user_id, db)
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Failed to decrement credits for {payload.user_id}: {e}", exc_info=True)
        remaining_credits = current_credits - 1

    # Step 5: Null out fields user didn't request
    if not payload.include_title:
        result.meta_title = None
    if not payload.include_description:
        result.meta_description = None
    if not payload.include_alt_text:
        result.alt_text = None
    if not payload.include_file_name:
        result.file_name = None
    if not payload.include_tags:
        result.tags = []

    result.remaining_credits = remaining_credits

    # Step 6: Save generation to history, keep only the 3 most recent
    HISTORY_LIMIT = 3
    try:
        generation = Generation(
            user_id=payload.user_id,
            image_url=str(payload.image_url) if payload.image_url else None,
            meta_title=result.meta_title,
            meta_description=result.meta_description,
            alt_text=result.alt_text,
            file_name=result.file_name,
            tags=json.dumps(result.tags) if result.tags else None
        )
        db.add(generation)
        db.flush()  # Get the new row's id before pruning

        # Delete oldest rows beyond the limit
        recent_ids = db.scalars(
            select(Generation.id)
            .where(Generation.user_id == payload.user_id)
            .order_by(Generation.created_at.desc())
            .limit(HISTORY_LIMIT)
        ).all()

        db.query(Generation).filter(
            Generation.user_id == payload.user_id,
            Generation.id.notin_(recent_ids)
        ).delete(synchronize_session=False)

        db.commit()
    except Exception as e:
        # Non-fatal: log and continue
        logger.error(f"Failed to save generation history for {payload.user_id}: {e}", exc_info=True)

    logger.info(f"SEO assets generated for {payload.user_id}, remaining credits: {remaining_credits}")
    return result


# --- ENDPOINT: GUMROAD WEBHOOK ---
@app.post("/webhook")
@limiter.limit("100/minute")
async def gumroad_webhook(request: Request, db: Database):
    form_data = await request.form()

    event_type = form_data.get("event") or form_data.get("event_type") or "sale"
    logger.info(f"Webhook received: event_type={event_type}, IP={get_remote_address(request)}")

    uid = _extract_uid(form_data)

    if event_type == "sale_refunded":
        if uid:
            user = db.scalar(select(User).where(User.id == uid))
            if user:
                logger.info(f"Refund logged for user {uid}. Credits remain: {user.credits}")
                return {"status": "refund_logged", "user_id": uid, "credits": user.credits}
        return {"status": "ignored", "reason": "no_user_found"}

    sale_id = form_data.get("sale_id")

    if not uid:
        logger.error(f"No UID in webhook. Available keys: {list(form_data.keys())}")
        return {"status": "no_user_id", "available_keys": list(form_data.keys())}

    user = db.scalar(select(User).where(User.id == uid))

    if user:
        old_credits = user.credits
        user.credits += CREDITS_PER_PURCHASE
        user.gumroad_sale_id = sale_id
        db.commit()
        db.refresh(user)
        logger.info(f"Added {CREDITS_PER_PURCHASE} credits to {uid}: {old_credits} -> {user.credits}")
        return {
            "status": "credits_added",
            "user_id": uid,
            "credits_added": CREDITS_PER_PURCHASE,
            "new_credits": user.credits
        }
    else:
        new_user = User(
            id=uid,
            credits=FREE_CREDITS + CREDITS_PER_PURCHASE,
            gumroad_sale_id=sale_id
        )
        db.add(new_user)
        db.commit()
        logger.info(f"Created user {uid} with {new_user.credits} credits via webhook")
        return {"status": "user_created", "user_id": uid, "credits": new_user.credits}


# --- UTILS ---
def build_text_context(payload: SeoRequest) -> str:
    parts = ["Task: Generate SEO assets for this photograph."]
    if payload.page_title:
        parts.append(f"Page Title: {payload.page_title}")
    if payload.keywords:
        parts.append(f"Photographer's Keywords: {', '.join(payload.keywords)}")
    reqs = []
    if payload.include_title:
        reqs.append("Meta Title")
    if payload.include_description:
        reqs.append("Meta Description")
    if payload.include_alt_text:
        reqs.append("Alt Text")
    if payload.include_file_name:
        reqs.append("SEO Filename")
    if payload.include_tags:
        reqs.append(f"{payload.tag_count} Tags")
    parts.append(f"GENERATE ONLY: {', '.join(reqs)}. Leave other fields empty/null.")
    return "\n".join(parts)


def _extract_uid(form_data) -> Optional[str]:
    possible_keys = [
        "custom_fields[user_id]",
        "custom[user_id]",
        "uid",
        "custom_fields.user_id",
        "custom_user_id",
        "customFields[user_id]",
        "custom_fields%5Buser_id%5D",
        "url_params[custom_fields%5Buser_id%5D]"
    ]
    for key in possible_keys:
        value = form_data.get(key)
        if value:
            return value
    return None
