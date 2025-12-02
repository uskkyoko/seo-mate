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
    
    # 2. Credits: Total credits available (starts with 5 free credits, can buy more)
    credits: Mapped[int] = mapped_column(Integer, default=5, nullable=False)

    # 3. Stripe Customer ID: Optional String (for tracking purchases)
    stripe_customer_id: Mapped[Optional[str]] = mapped_column(String, nullable=True)