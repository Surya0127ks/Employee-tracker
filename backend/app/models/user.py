from datetime import datetime

from sqlalchemy import Column, DateTime, Integer, String, Boolean
from sqlalchemy.orm import relationship

from app.core.database import Base


class User(Base):
    __tablename__ = "users"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String, nullable=False)
    email = Column(String, unique=True, index=True, nullable=False)
    password_hash = Column(String, nullable=False)
    company_code = Column(String, nullable=True)
    is_admin = Column(Boolean, default=False)
    admin_level = Column(Integer, default=0)  # 0=user, 1=low, 2=semi, 3=full
    workday_hours = Column(Integer, default=8)
    created_at = Column(DateTime, default=datetime.utcnow)

    work_sessions = relationship("WorkSession", back_populates="user", cascade="all, delete-orphan")
    screenshots = relationship("Screenshot", back_populates="user", cascade="all, delete-orphan")
