from typing import List, Optional
from pydantic import BaseModel
from datetime import date, datetime
from sqlalchemy import String, ForeignKey, Table, Column, Boolean, Date, DateTime, func, Integer
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column, relationship

class Base(DeclarativeBase):
    pass

class User(Base):
    __tablename__ = "users"

    # 1. ID: String (UUID)
    id: Mapped[str] = mapped_column(String, primary_key=True)
    
    # 2. Plan: Defaults to 'free'
    plan: Mapped[str] = mapped_column(String(20), default="free", nullable=False)
    
    # 3. Usage: Defaults to 0
    usage: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    
    # 4. Month: String "YYYY-MM"
    month: Mapped[str] = mapped_column(String(7), nullable=False)

    # 5. Stripe Customer ID: Optional String
    stripe_customer_id: Mapped[Optional[str]] = mapped_column(String, nullable=True)