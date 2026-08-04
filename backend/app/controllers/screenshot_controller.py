from datetime import datetime
import os
import re
import shutil

from fastapi import HTTPException, UploadFile, status
from fastapi.responses import FileResponse
from sqlalchemy import or_
from sqlalchemy.orm import Session

from app.models.screenshot import Screenshot
from app.models.user import User
from app.models.work_session import WorkSession
from app.schemas.screenshot_schema import ScreenshotResponse

UPLOAD_BASE = os.path.abspath(
    os.path.join(os.path.dirname(__file__), "..", "storage", "uploads")
)
ONLINE_UPLOADS = os.path.join(UPLOAD_BASE, "online")
OFFLINE_UPLOADS = os.path.join(UPLOAD_BASE, "offline")

os.makedirs(ONLINE_UPLOADS, exist_ok=True)
os.makedirs(OFFLINE_UPLOADS, exist_ok=True)


def parse_captured_time(captured_at: str | None) -> datetime:
    if not captured_at:
        return datetime.utcnow()
    return datetime.fromisoformat(captured_at.replace("Z", "+00:00"))


def safe_filename_part(value: str) -> str:
    if not value:
        return ""
    normalized = value.strip()
    return re.sub(r"[^a-zA-Z0-9._-]+", "_", normalized)


def normalize_upload_username(username: str | None, user_id: int) -> str:
    candidate = (username or "").strip()
    if candidate:
        return candidate
    return f"user_{user_id}"


def screenshot_filename(captured_time: datetime) -> str:
    timestamp = captured_time.strftime("%Y-%m-%d_%H-%M-%S")
    return f"screenshot_{timestamp}.png"


def get_user_upload_dir(username: str, upload_type: str = "online") -> str:
    """Get or create a user-specific upload directory using their name."""
    safe_name = safe_filename_part(username)
    if not safe_name:
        safe_name = "user"
    base_dir = ONLINE_UPLOADS if upload_type == "online" else OFFLINE_UPLOADS
    user_dir = os.path.join(base_dir, safe_name)

    # Ensure the directory exists
    os.makedirs(user_dir, exist_ok=True)
    return user_dir


def create_user_upload_directory(current_user: User) -> str:
    """Ensure the authenticated user's online upload directory exists."""
    username = normalize_upload_username(current_user.name, current_user.id)
    return get_user_upload_dir(username, upload_type="online")


def save_screenshot_upload(
    session_id: str,
    image: UploadFile,
    captured_at: str | None,
    current_user: User,
    db: Session,
) -> dict:
    """Persist an uploaded screenshot for an authenticated user's session.

    Screenshots are stored in: app/storage/uploads/online/<username>/screenshot_<timestamp>.png
    This allows easy per-user tracking and management.
    """
    session = (
        db.query(WorkSession)
        .filter(
            or_(
                WorkSession.session_id == session_id,
                WorkSession.id == int(session_id) if session_id.isdigit() else False,
            ),
            WorkSession.user_id == current_user.id,
        )
        .first()
    )

    if not session:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Session not found",
        )

    captured_time = parse_captured_time(captured_at)
    canonical_session_id = session.session_id or str(session.id)
    filename = screenshot_filename(captured_time)

    # Use the user's name for the online upload folder structure
    username = normalize_upload_username(current_user.name, current_user.id)
    user_dir = get_user_upload_dir(username, upload_type="online")
    file_path = os.path.abspath(os.path.join(user_dir, filename))

    with open(file_path, "wb") as buffer:
        shutil.copyfileobj(image.file, buffer)

    screenshot = Screenshot(
        user_id=current_user.id,
        session_id=canonical_session_id,
        image_path=file_path,
        captured_at=captured_time,
        synced=True,
    )

    db.add(screenshot)
    db.commit()

    return {
        "message": "Screenshot uploaded",
        "file_path": file_path,
        "screenshot_id": screenshot.id,
        "user_folder": user_dir,
    }


def get_screenshot_history(current_user: User, db: Session) -> list[ScreenshotResponse]:
    screenshots = (
        db.query(Screenshot)
        .filter(Screenshot.user_id == current_user.id)
        .order_by(Screenshot.captured_at.desc())
        .all()
    )

    responses = []
    for item in screenshots:
        public_session_id = str(item.session_id)
        if public_session_id.isdigit():
            session = (
                db.query(WorkSession)
                .filter(
                    WorkSession.id == int(public_session_id),
                    WorkSession.user_id == current_user.id,
                )
                .first()
            )
            if session and session.session_id:
                public_session_id = session.session_id

        responses.append(
            ScreenshotResponse(
                id=item.id,
                session_id=public_session_id,
                captured_at=item.captured_at,
                image_url=f"/screenshots/{item.id}/image",
            )
        )

    return responses


def get_screenshot_image(screenshot_id: int, current_user: User, db: Session):
    screenshot = db.query(Screenshot).filter(Screenshot.id == screenshot_id).first()

    if not screenshot:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Screenshot not found.",
        )

    # Allow admin to view any user's screenshots, or regular users to view their own
    if not current_user.is_admin and screenshot.user_id != current_user.id:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Screenshot not found.",
        )

    if not os.path.exists(screenshot.image_path):
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Screenshot image file missing.",
        )

    return FileResponse(screenshot.image_path, media_type="image/png")
