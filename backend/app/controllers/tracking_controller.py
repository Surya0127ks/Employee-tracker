from datetime import datetime

from fastapi import HTTPException, status
from sqlalchemy import or_
from sqlalchemy.orm import Session

from app.models.user import User
from app.models.work_session import WorkSession
from app.schemas.tracking_schema import (
    CreateSessionRequest,
    UpdateSessionRequest,
    CloseSessionRequest,
    SessionResponse,
    StartTrackingRequest,
    StopTrackingRequest,
)


def create_session(
    current_user: User,
    db: Session,
) -> SessionResponse:
    """Create a new work session for the current user."""

    session = WorkSession(
        user_id=current_user.id,
        status="active",
        elapsed_seconds=0,
    )

    db.add(session)
    db.commit()
    db.refresh(session)

    return SessionResponse(
        id=session.id,
        session_id=session.session_id,
        user_id=session.user_id,
        start_time=session.start_time,
        end_time=session.end_time,
        elapsed_seconds=session.elapsed_seconds,
        status=session.status,
        paused_at=session.paused_at,
        total_paused_seconds=session.total_paused_seconds,
    )


def update_session(
    session_id: str,
    request: UpdateSessionRequest,
    current_user: User,
    db: Session,
) -> SessionResponse:
    """Update session elapsed time and status."""

    session = (
        db.query(WorkSession)
        .filter(
            or_(
                WorkSession.session_id == str(session_id),
                WorkSession.id == int(session_id) if str(session_id).isdigit() else False,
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

    session.elapsed_seconds = request.elapsed_seconds
    if request.status:
        session.status = request.status

    db.commit()
    db.refresh(session)

    return SessionResponse(
        id=session.id,
        session_id=session.session_id,
        user_id=session.user_id,
        start_time=session.start_time,
        end_time=session.end_time,
        elapsed_seconds=session.elapsed_seconds,
        status=session.status,
        paused_at=session.paused_at,
        total_paused_seconds=session.total_paused_seconds,
    )


def close_session(
    session_id: str,
    request: CloseSessionRequest,
    current_user: User,
    db: Session,
) -> SessionResponse:
    """Close a work session."""

    session = (
        db.query(WorkSession)
        .filter(
            or_(
                WorkSession.session_id == str(session_id),
                WorkSession.id == int(session_id) if str(session_id).isdigit() else False,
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

    session.end_time = request.end_time or datetime.utcnow()
    session.elapsed_seconds = request.elapsed_seconds
    session.status = "closed"

    db.commit()
    db.refresh(session)

    return SessionResponse(
        id=session.id,
        session_id=session.session_id,
        user_id=session.user_id,
        start_time=session.start_time,
        end_time=session.end_time,
        elapsed_seconds=session.elapsed_seconds,
        status=session.status,
        paused_at=session.paused_at,
        total_paused_seconds=session.total_paused_seconds,
    )


def start_tracking_session(
    request: StartTrackingRequest | None,
    current_user: User,
    db: Session,
) -> dict:
    """Start a new tracking session for the current user.

    If the user already has a running session, return the existing session id.
    """
    active_session = (
        db.query(WorkSession)
        .filter(
            WorkSession.user_id == current_user.id,
            WorkSession.status == "active",
            WorkSession.end_time.is_(None),
        )
        .first()
    )
    if active_session:
        return {
            "message": "Tracking already running",
            "session_id": active_session.session_id,
        }

    session = WorkSession(user_id=current_user.id)
    if request and request.started_at:
        session.start_time = request.started_at

    db.add(session)
    db.commit()
    db.refresh(session)

    return {
        "message": "Tracking started",
        "session_id": session.session_id,
    }


def stop_tracking_session(
    request: StopTrackingRequest,
    current_user: User,
    db: Session,
) -> dict:
    """Stop an existing tracking session and mark it as completed.

    This endpoint is also used during offline queue sync after local sessions
    are replayed to the backend.
    """
    session = (
        db.query(WorkSession)
        .filter(
            or_(
                WorkSession.session_id == str(request.session_id),
                WorkSession.id == int(request.session_id)
                if str(request.session_id).isdigit()
                else False,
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

    session.end_time = request.ended_at or datetime.utcnow()
    session.status = "closed"

    db.commit()

    return {"message": "Tracking stopped"}


def batch_sync(request, current_user: User, db: Session):
    """Accept a batch sync payload containing sessions and screenshots.

    This is a lightweight implementation that creates or updates session
    records and persists screenshot metadata. Screenshot binary uploads
    should still be sent via the `/screenshots/upload` endpoint.
    """
    synced = 0
    errors = []

    # Process sessions
    for s in getattr(request, "sessions", []) or []:
        try:
            existing = (
                db.query(WorkSession)
                .filter(
                    WorkSession.session_id == s.session_id,
                    WorkSession.user_id == current_user.id,
                )
                .first()
            )
            if not existing:
                ws = WorkSession(
                    user_id=current_user.id,
                    session_id=s.session_id,
                    start_time=s.start_time,
                    end_time=s.end_time,
                    elapsed_seconds=s.elapsed_seconds,
                    status=s.status,
                )
                db.add(ws)
            else:
                existing.elapsed_seconds = s.elapsed_seconds
                existing.status = s.status

            db.commit()
            synced += 1
        except Exception as e:
            db.rollback()
            errors.append(str(e))

    # Process screenshots metadata
    from app.models.screenshot import Screenshot

    for sc in getattr(request, "screenshots", []) or []:
        try:
            screenshot = Screenshot(
                user_id=current_user.id,
                session_id=sc.session_id,
                image_path=sc.file_path,
                captured_at=sc.timestamp,
                synced=True,
            )
            db.add(screenshot)
            db.commit()
            synced += 1
        except Exception as e:
            db.rollback()
            errors.append(str(e))

    return {
        "message": "Batch sync processed",
        "synced_count": synced,
        "errors": errors,
    }
