from sqlalchemy import Column, Integer, String, DateTime, Boolean, ForeignKey
from sqlalchemy.orm import relationship
from datetime import datetime

from app.core.database import Base


class Screenshot(Base):
    __tablename__ = "screenshots"

    id = Column(Integer, primary_key=True, index=True)

    user_id = Column(Integer, ForeignKey("users.id"), nullable=False, index=True)
    user = relationship("User", back_populates="screenshots")

    session_id = Column(String, nullable=False, index=True)

    image_path = Column(String, nullable=False)

    captured_at = Column(DateTime, default=datetime.utcnow)

    synced = Column(Boolean, default=False, index=True)
