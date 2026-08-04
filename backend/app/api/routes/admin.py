import os
from typing import Optional
from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.responses import FileResponse
from sqlalchemy import func, cast, Date
from datetime import datetime, timedelta
from sqlalchemy.orm import Session
from pydantic import BaseModel

from app.api.dependencies import get_current_user
from app.controllers.auth_controller import (
    to_user_response,
    normalize_email,
)
from app.core.database import get_db
from app.core.security import verify_password, create_token, hash_password
from app.models.user import User
from app.models.screenshot import Screenshot
from app.models.work_session import WorkSession
from app.schemas.auth_schema import AuthResponse, LoginRequest


class BulkDeleteScreenshotsRequest(BaseModel):
    screenshot_ids: list[int]


router = APIRouter()


class AdminUpdateUserRequest(BaseModel):
    name: Optional[str] = None
    email: Optional[str] = None
    password: Optional[str] = None
    workday_hours: Optional[int] = None


class SetAdminLevelRequest(BaseModel):
    admin_level: int  # 0=user, 1=low, 2=semi, 3=full


# Admin level descriptions
ADMIN_LEVELS = {
    0: "User (no admin access)",
    1: "Low Admin — can view dashboard only, no screenshots",
    2: "Semi Admin — can view dashboard & screenshots, cannot modify other admins",
    3: "Full Admin — full access including managing other admins",
}


def require_admin(current_user: User) -> None:
    if not current_user.is_admin:

        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Admin access required.",
        )


def require_full_admin(current_user: User) -> None:
    """Only full admins (level 3) can manage other admins."""
    if not current_user.is_admin or current_user.admin_level < 3:

        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Full admin access required for this operation.",
        )


@router.post("/login", response_model=AuthResponse)
def admin_login(request: LoginRequest, db: Session = Depends(get_db)):
    """Admin-only login: only allows users with is_admin=True."""

    email = normalize_email(request.email)
    user = db.query(User).filter(User.email == email).first()

    if not user:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password.",
        )


    if not verify_password(request.password, user.password_hash):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password.",
        )

    if not user.is_admin:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Access denied. Admin credentials required.",
        )

    return AuthResponse(token=create_token(user.id), user=to_user_response(user))


@router.get("/users")
def list_users(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    require_admin(current_user)
    users = db.query(User).all()
    results = []
    for u in users:
        base = to_user_response(u).dict()
        base["created_at"] = u.created_at
        base["total_screenshots"] = len(u.screenshots) if u.screenshots else 0
        base["total_sessions"] = len(u.work_sessions) if u.work_sessions else 0
        results.append(base)
    return results


@router.put("/users/{user_id}")
def update_user(
    user_id: int,
    request: AdminUpdateUserRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):

    require_admin(current_user)
    user = db.query(User).filter(User.id == user_id).first()
    if not user:
        raise HTTPException(status_code=404, detail="User not found")

    if request.name is not None:
        user.name = request.name.strip()
    if request.email is not None:
        user.email = normalize_email(request.email)
    if request.password is not None:
        user.password_hash = hash_password(request.password)
    if request.workday_hours is not None:
        if request.workday_hours < 1 or request.workday_hours > 24:
            raise HTTPException(
                status_code=400, detail="Workday hours must be between 1 and 24"
            )
        user.workday_hours = request.workday_hours

    db.commit()
    db.refresh(user)
    return to_user_response(user)


@router.delete("/users/{user_id}")
def delete_user(
    user_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):

    require_admin(current_user)
    if current_user.id == user_id:
        raise HTTPException(status_code=400, detail="Cannot delete your own admin account")

    user = db.query(User).filter(User.id == user_id).first()
    if not user:
        raise HTTPException(status_code=404, detail="User not found")

    # Clean up physical screenshots
    for screenshot in user.screenshots:
        if screenshot.image_path and os.path.exists(screenshot.image_path):
            try:
                os.remove(screenshot.image_path)
            except OSError:
                pass
    # Explicitly delete child records to avoid foreign key constraint errors
    db.query(WorkSession).filter(WorkSession.user_id == user_id).delete()
    db.query(Screenshot).filter(Screenshot.user_id == user_id).delete()
                
    db.delete(user)
    db.commit()
    return {"message": f"User {user.name} and all associated data deleted successfully"}


@router.post("/users/{user_id}/make-admin")
def make_user_admin(
    user_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Legacy alias for setting admin level to full admin."""
    require_full_admin(current_user)
    
    user = db.query(User).filter(User.id == user_id).first()
    if not user:
        raise HTTPException(status_code=404, detail="User not found")
        
    user.is_admin = True
    user.admin_level = 3
    db.commit()
    db.refresh(user)
    return {"message": f"User '{user.name}' granted full admin access", "user": to_user_response(user)}


@router.post("/users/{user_id}/set-admin-level")
def set_admin_level(
    user_id: int,
    request: SetAdminLevelRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Set admin level for a user. Only full admins (level 3) can do this."""

    require_full_admin(current_user)

    if request.admin_level < 0 or request.admin_level > 3:
        raise HTTPException(status_code=400, detail="Admin level must be 0, 1, 2, or 3")

    user = db.query(User).filter(User.id == user_id).first()
    if not user:
        raise HTTPException(status_code=404, detail="User not found")

    if request.admin_level == 0:
        user.is_admin = False
        user.admin_level = 0
        msg = f"Admin access removed from '{user.name}'"
    else:
        user.is_admin = True
        user.admin_level = request.admin_level
        msg = f"User '{user.name}' set to {ADMIN_LEVELS.get(request.admin_level, f'level {request.admin_level}')}"

    db.commit()
    db.refresh(user)
    return {"message": msg, "user": to_user_response(user)}


@router.post("/users/{user_id}/remove-admin")
def remove_admin(
    user_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Remove admin access from a user. Only full admins (level 3) can do this."""

    require_full_admin(current_user)

    if user_id == current_user.id:
        raise HTTPException(
            status_code=400,
            detail="You cannot remove your own admin access. Ask another full admin.",
        )

    user = db.query(User).filter(User.id == user_id).first()
    if not user:
        raise HTTPException(status_code=404, detail="User not found")
    if not user.is_admin:
        raise HTTPException(status_code=400, detail="User is not an admin")

    user.is_admin = False
    user.admin_level = 0
    db.commit()
    db.refresh(user)
    return {
        "message": f"Admin access removed from '{user.name}'",
        "user": to_user_response(user),
    }


@router.get("/admin-levels")
def get_admin_levels(current_user: User = Depends(get_current_user)):
    """Return available admin levels and their descriptions."""
    require_admin(current_user)
    return {"levels": ADMIN_LEVELS}



@router.get("/screenshots/{screenshot_id}/image")
def admin_screenshot_image(
    screenshot_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Serve screenshot image for admin view.
    Full (3) and Semi (2) admins can view screenshots. Low (1) cannot."""

    require_admin(current_user)
    if current_user.admin_level < 2:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Semi or Full admin access required to view screenshots.",
        )

    screenshot = db.query(Screenshot).filter(Screenshot.id == screenshot_id).first()
    if not screenshot:
        raise HTTPException(status_code=404, detail="Screenshot not found")

    if not os.path.exists(screenshot.image_path):
        raise HTTPException(status_code=404, detail="Screenshot image file missing.")

    return FileResponse(screenshot.image_path, media_type="image/png")


@router.get("/users/{user_id}/usage")
def get_user_usage_stats(
    user_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Get user tracking stats."""

    require_admin(current_user)

    fourteen_days_ago = datetime.utcnow() - timedelta(days=14)

    session_stats = (
        db.query(
            cast(WorkSession.start_time, Date).label("date"),
            func.count(WorkSession.id).label("session_count"),
            func.sum(WorkSession.elapsed_seconds).label("total_seconds"),
            func.sum(WorkSession.total_paused_seconds).label("total_paused"),
        )
        .filter(
            WorkSession.user_id == user_id,
            WorkSession.start_time >= fourteen_days_ago,
        )
        .group_by(cast(WorkSession.start_time, Date))
        .order_by(cast(WorkSession.start_time, Date).desc())
        .all()
    )

    screenshot_counts = (
        db.query(
            cast(Screenshot.captured_at, Date).label("date"),
            func.count(Screenshot.id).label("count"),
        )
        .filter(
            Screenshot.user_id == user_id,
            Screenshot.captured_at >= fourteen_days_ago,
        )
        .group_by(cast(Screenshot.captured_at, Date))
        .all()
    )

    screenshot_map = {str(row.date): row.count for row in screenshot_counts}

    total_screenshots = (
        db.query(func.count(Screenshot.id))
        .filter(Screenshot.user_id == user_id)
        .scalar()
        or 0
    )

    total_sessions = (
        db.query(func.count(WorkSession.id))
        .filter(WorkSession.user_id == user_id)
        .scalar()
        or 0
    )

    week_ago = datetime.utcnow() - timedelta(days=7)
    weekly_seconds = (
        db.query(func.coalesce(func.sum(WorkSession.elapsed_seconds), 0))
        .filter(
            WorkSession.user_id == user_id,
            WorkSession.start_time >= week_ago,
        )
        .scalar()
        or 0
    )

    paused_sessions = (
        db.query(func.count(WorkSession.id))
        .filter(
            WorkSession.user_id == user_id,
            WorkSession.status == "paused",
        )
        .scalar()
        or 0
    )

    days = []
    for row in session_stats:
        date_str = str(row.date)
        days.append(
            {
                "date": date_str,
                "sessions": row.session_count,
                "elapsed_seconds": row.total_seconds or 0,
                "paused_seconds": row.total_paused or 0,
                "screenshots": screenshot_map.get(date_str, 0),
            }
        )

    return {
        "total_sessions": total_sessions,
        "total_screenshots": total_screenshots,
        "total_paused_sessions": paused_sessions,
        "weekly_seconds": weekly_seconds,
        "daily_stats": days,
    }


@router.get("/users/{user_id}/screenshots")
def list_user_screenshots(
    user_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):

    require_admin(current_user)
    if current_user.admin_level < 2:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Semi or Full admin access required to view screenshots.",
        )

    screenshots = (
        db.query(Screenshot)
        .filter(Screenshot.user_id == user_id)
        .order_by(Screenshot.captured_at.desc())
        .all()
    )
    return [
        {
            "id": s.id,
            "user_id": s.user_id,
            "session_id": s.session_id,
            "image_path": s.image_path,
            "image_url": f"/admin/screenshots/{s.id}/image",
            "captured_at": s.captured_at.isoformat(),
            "synced": s.synced,
        }
        for s in screenshots
    ]


@router.delete("/screenshots/{screenshot_id}")
def delete_screenshot(
    screenshot_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):

    require_admin(current_user)
    if current_user.admin_level < 2:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Semi or Full admin access required to manage screenshots.",
        )

    screenshot = db.query(Screenshot).filter(Screenshot.id == screenshot_id).first()
    if not screenshot:
        raise HTTPException(status_code=404, detail="Screenshot not found")

    if screenshot.image_path and os.path.exists(screenshot.image_path):
        try:
            os.remove(screenshot.image_path)
        except OSError:
            pass

    db.delete(screenshot)
    db.commit()
    return {"message": "Screenshot deleted successfully"}


@router.post("/screenshots/bulk-delete")
def bulk_delete_screenshots(
    request: BulkDeleteScreenshotsRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):

    require_admin(current_user)
    if current_user.admin_level < 2:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Semi or Full admin access required to manage screenshots.",
        )

    if not request.screenshot_ids:
        raise HTTPException(status_code=400, detail="No screenshot IDs provided.")

    screenshots = (
        db.query(Screenshot).filter(Screenshot.id.in_(request.screenshot_ids)).all()
    )

    deleted_count = 0
    for screenshot in screenshots:
        if screenshot.image_path and os.path.exists(screenshot.image_path):
            try:
                os.remove(screenshot.image_path)
            except OSError:
                pass
        db.delete(screenshot)
        deleted_count += 1

    db.commit()
    return {
        "message": f"Deleted {deleted_count} screenshot(s) successfully.",
        "deleted_count": deleted_count,
    }
