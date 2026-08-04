from fastapi import Depends
from sqlalchemy.orm import Session

from app.controllers.auth_controller import auth_header, get_current_user_from_header
from app.core.database import get_db
from app.models.user import User


def get_current_user(
    authorization: str | None = Depends(auth_header),
    db: Session = Depends(get_db),
) -> User:
    return get_current_user_from_header(authorization, db)
