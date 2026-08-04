from datetime import datetime
from typing import Optional

from pydantic import BaseModel


class ScreenshotResponse(BaseModel):
    id: int
    session_id: str
    captured_at: datetime
    image_url: str
    synced: bool = False


class ScreenshotUploadRequest(BaseModel):
    session_id: str
    captured_at: Optional[datetime] = None
