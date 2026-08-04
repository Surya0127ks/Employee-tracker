from datetime import datetime
from typing import Optional, List, Union

from pydantic import BaseModel


class CreateSessionRequest(BaseModel):
    """Request to create a new work session."""

    pass


class UpdateSessionRequest(BaseModel):
    """Request to update session status and elapsed time."""

    elapsed_seconds: int
    status: Optional[str] = None  # active, paused, closed, offline


class CloseSessionRequest(BaseModel):
    """Request to close a session."""

    elapsed_seconds: int
    end_time: Optional[datetime] = None


class SessionResponse(BaseModel):
    """Response with session details."""

    id: int
    session_id: str
    user_id: int
    start_time: datetime
    end_time: Optional[datetime]
    elapsed_seconds: int
    status: str
    paused_at: Optional[datetime]
    total_paused_seconds: int


class ScreenshotMetadata(BaseModel):
    """Metadata for a screenshot in offline sync."""

    session_id: str
    user_id: int
    timestamp: datetime
    file_path: str
    synced: bool = False


class BatchSyncRequest(BaseModel):
    """Request to batch sync offline data."""

    sessions: List[SessionResponse]
    screenshots: List[ScreenshotMetadata]


class BatchSyncResponse(BaseModel):
    """Response from batch sync."""

    message: str
    synced_count: int
    errors: List[str] = []


# Legacy schemas for backward compatibility
class StartTrackingRequest(BaseModel):
    local_id: Optional[str] = None
    started_at: Optional[datetime] = None


class StopTrackingRequest(BaseModel):
    session_id: Union[str, int]
    ended_at: Optional[datetime] = None
