from fastapi import Header, HTTPException, status
from sqlalchemy.orm import Session

from app.core.security import create_token, hash_password, verify_password, verify_token
from app.models.user import User
from app.controllers.screenshot_controller import create_user_upload_directory
from app.schemas.auth_schema import (
    AuthResponse,
    LoginRequest,
    RegisterRequest,
    UserResponse,
    UpdateUserRequest,
)


def normalize_email(email: str) -> str:
    return email.strip().lower()


def validate_email(email: str) -> None:
    if "@" not in email or "." not in email.rsplit("@", 1)[-1]:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Enter a valid email address.",
        )


def to_user_response(user: User) -> UserResponse:
    # Fix: if user is admin but admin_level is None/0, default to Full Admin (3)
    admin_level = (
        user.admin_level if hasattr(user, "admin_level") and user.admin_level else 0
    )
    if user.is_admin and admin_level < 1:
        admin_level = 3
    return UserResponse(
        id=user.id,
        name=user.name,
        email=user.email,
        company_code=user.company_code,
        is_admin=user.is_admin if hasattr(user, "is_admin") else False,
        admin_level=admin_level,
        workday_hours=user.workday_hours if hasattr(user, "workday_hours") else 8,
    )


def register_user(request: RegisterRequest, db: Session) -> AuthResponse:
    email = normalize_email(request.email)
    validate_email(email)

    existing_user = db.query(User).filter(User.email == email).first()
    if existing_user:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="An account with this email already exists.",
        )

    # If user wants to register as admin, check that no admin exists yet
    is_admin = False
    if request.register_as_admin:
        existing_admin = db.query(User).filter(User.is_admin == True).first()
        if existing_admin:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="An admin account already exists. Contact your system administrator.",
            )
        is_admin = True

    user = User(
        name=request.name.strip(),
        email=email,
        password_hash=hash_password(request.password),
        company_code=request.company_code.strip() if request.company_code else None,
        is_admin=is_admin,
        admin_level=3 if is_admin else 0,  # First admin gets full access (level 3)
    )
    db.add(user)
    db.commit()
    db.refresh(user)

    # Create the user's online upload directory
    try:
        create_user_upload_directory(user)
    except Exception as e:
        print(f"[WARNING] Failed to create user upload directory: {e}")
        # Don't fail the registration if directory creation fails

    return AuthResponse(token=create_token(user.id), user=to_user_response(user))


def login_user(request: LoginRequest, db: Session) -> AuthResponse:
    email = normalize_email(request.email)
    user = db.query(User).filter(User.email == email).first()

    if not user or not verify_password(request.password, user.password_hash):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password.",
        )

    # Prevent admin users from logging in via regular user endpoint
    if user.is_admin:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Use the admin login portal. Regular login is for employees only.",
        )

    # Ensure user upload directory exists (in case it wasn't created during signup)
    try:
        create_user_upload_directory(user)
    except Exception as e:
        print(f"[WARNING] Failed to create user upload directory on login: {e}")
        # Don't fail the login if directory creation fails

    return AuthResponse(token=create_token(user.id), user=to_user_response(user))


def get_current_user_from_header(
    authorization: str | None,
    db: Session,
) -> User:
    if not authorization or not authorization.startswith("Bearer "):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication required.",
        )

    user_id = verify_token(authorization.removeprefix("Bearer ").strip())
    if not user_id:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired token.",
        )

    user = db.query(User).filter(User.id == user_id).first()
    if not user:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="User not found.",
        )

    return user


def auth_header(authorization: str | None = Header(default=None)) -> str | None:
    return authorization
