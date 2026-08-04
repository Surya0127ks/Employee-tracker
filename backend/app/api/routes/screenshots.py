from fastapi import APIRouter, UploadFile, File, Form
from sqlalchemy.orm import Session
from fastapi import Depends

from app.api.dependencies import get_current_user
from app.controllers.screenshot_controller import (
    get_screenshot_history,
    get_screenshot_image,
    save_screenshot_upload,
)
from app.core.database import get_db
from app.models.user import User
from app.schemas.screenshot_schema import ScreenshotResponse

router = APIRouter()

# Screenshots API route: receive screenshot uploads from the client or offline sync module.


@router.post("/upload")
def upload_screenshot(
    session_id: str = Form(...),
    image: UploadFile = File(...),
    captured_at: str | None = Form(None),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return save_screenshot_upload(session_id, image, captured_at, current_user, db)


@router.get("/history", response_model=list[ScreenshotResponse])
def list_screenshots(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return get_screenshot_history(current_user, db)


@router.get("/{screenshot_id}/image")
def screenshot_image(
    screenshot_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return get_screenshot_image(screenshot_id, current_user, db)
