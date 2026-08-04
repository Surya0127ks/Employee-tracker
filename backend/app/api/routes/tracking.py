from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.api.dependencies import get_current_user
from app.controllers.tracking_controller import (
    create_session,
    update_session,
    close_session,
    start_tracking_session,
    stop_tracking_session,
)
from app.core.database import get_db
from app.models.user import User
from app.schemas.tracking_schema import (
    CreateSessionRequest,
    UpdateSessionRequest,
    CloseSessionRequest,
    SessionResponse,
    StartTrackingRequest,
    StopTrackingRequest,
)
from app.schemas.tracking_schema import BatchSyncRequest, BatchSyncResponse
from app.controllers.tracking_controller import batch_sync

router = APIRouter()

# Tracking API routes: manage the work session lifecycle.


@router.post("/sessions", response_model=SessionResponse)
def create_tracking_session(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Create a new work session."""
    return create_session(current_user, db)


@router.patch("/sessions/{session_id}", response_model=SessionResponse)
def update_tracking_session(
    session_id: str,
    request: UpdateSessionRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Update session elapsed time and status."""
    return update_session(session_id, request, current_user, db)


@router.post("/sessions/{session_id}/close", response_model=SessionResponse)
def close_tracking_session(
    session_id: str,
    request: CloseSessionRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Close a work session."""
    return close_session(session_id, request, current_user, db)


@router.post("/start")
def start_tracking(
    request: StartTrackingRequest | None = None,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return start_tracking_session(request, current_user, db)


@router.post("/stop")
def stop_tracking(
    request: StopTrackingRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return stop_tracking_session(request, current_user, db)


@router.post("/sync/batch", response_model=BatchSyncResponse)
def sync_batch(
    request: BatchSyncRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return batch_sync(request, current_user, db)
