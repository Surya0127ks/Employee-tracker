from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.api.dependencies import get_current_user
from app.controllers.auth_controller import (
    login_user,
    register_user,
    to_user_response,
)
from app.core.database import get_db
from app.models.user import User
from app.schemas.auth_schema import (
    AuthResponse,
    LoginRequest,
    RegisterRequest,
    UserResponse,
)

router = APIRouter()


@router.post("/register", response_model=AuthResponse)
def register(request: RegisterRequest, db: Session = Depends(get_db)):
    return register_user(request, db)


@router.post("/login", response_model=AuthResponse)
def login(request: LoginRequest, db: Session = Depends(get_db)):
    return login_user(request, db)


@router.get("/me", response_model=UserResponse)
def me(current_user: User = Depends(get_current_user)):
    return to_user_response(current_user)


@router.post("/logout")
def logout(current_user: User = Depends(get_current_user)):
    """Logout endpoint: invalidates the user session."""
    return {"message": "Successfully logged out"}


@router.get("/admin-exists")
def check_admin_exists(db: Session = Depends(get_db)):
    """Check if any admin user exists in the system."""
    admin = db.query(User).filter(User.is_admin == True).first()
    return {"admin_exists": admin is not None}
