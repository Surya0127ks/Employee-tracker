from sqlalchemy import Column, Integer, DateTime, String, ForeignKey
from sqlalchemy.orm import relationship
from datetime import datetime
import uuid

from app.core.database import Base


class WorkSession(Base):
    __tablename__ = "work_sessions"

    id = Column(Integer, primary_key=True, index=True)

    session_id = Column(
        String, default=lambda: str(uuid.uuid4()), unique=True, index=True
    )

    user_id = Column(Integer, ForeignKey("users.id"), nullable=False, index=True)
    user = relationship("User", back_populates="work_sessions")

    start_time = Column(DateTime, default=datetime.utcnow)

    end_time = Column(DateTime, nullable=True)

    elapsed_seconds = Column(Integer, default=0)

    status = Column(String, default="active")  # active, paused, closed, offline

    paused_at = Column(DateTime, nullable=True)

    total_paused_seconds = Column(Integer, default=0)
