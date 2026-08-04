"""Admin endpoint to connect to an external PostgreSQL database and sync data."""

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import create_engine, text
from sqlalchemy.orm import Session
from pydantic import BaseModel

from app.api.dependencies import get_current_user
from app.core.database import get_db, Base
from app.models.user import User
from app.models.work_session import WorkSession
from app.models.screenshot import Screenshot

router = APIRouter()


class ExternalDbRequest(BaseModel):
    database_url: str


def require_admin(current_user: User) -> None:
    if not current_user.is_admin:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Admin access required.",
        )


@router.post("/external-db/test")
def test_external_db_connection(
    request: ExternalDbRequest,
    current_user: User = Depends(get_current_user),
):
    """Test that the provided PostgreSQL connection string is valid."""
    require_admin(current_user)

    url = request.database_url.strip()
    if not url.startswith(
        ("postgresql://", "postgresql+psycopg2://", "postgresql+psycopg://")
    ):
        raise HTTPException(
            status_code=400,
            detail="Invalid database URL. Only PostgreSQL connection strings are supported.",
        )

    try:
        engine = create_engine(url, connect_args={"connect_timeout": 10})
        with engine.connect() as conn:
            result = conn.execute(text("SELECT 1"))
            result.scalar()
        engine.dispose()
        return {"status": "ok", "message": "Connection successful"}
    except Exception as e:
        raise HTTPException(
            status_code=400,
            detail=f"Connection failed: {str(e)}",
        )


@router.post("/external-db/sync")
def sync_to_external_db(
    request: ExternalDbRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Export current PostgreSQL data to an external PostgreSQL database."""
    require_admin(current_user)

    url = request.database_url.strip()
    if not url.startswith(
        ("postgresql://", "postgresql+psycopg2://", "postgresql+psycopg://")
    ):
        raise HTTPException(
            status_code=400,
            detail="Invalid database URL. Only PostgreSQL connection strings are supported.",
        )

    try:
        ext_engine = create_engine(url, connect_args={"connect_timeout": 10})
    except Exception as e:
        raise HTTPException(
            status_code=400, detail=f"Cannot create connection: {str(e)}"
        )

    try:
        # Create tables in the external DB if they don't exist
        Base.metadata.create_all(bind=ext_engine)

        # Disable foreign key checks for the duration of the sync
        with ext_engine.begin() as ext_conn:
            ext_conn.execute(text("SET session_replication_role = 'replica'"))

        stats = {"users": 0, "work_sessions": 0, "screenshots": 0}

        with ext_engine.begin() as ext_conn:
            # -- USERS ---------------------------------------------------
            local_users = db.query(User).all()
            if local_users:
                ext_conn.execute(text("TRUNCATE TABLE users CASCADE"))
                for u in local_users:
                    ext_conn.execute(
                        text("""INSERT INTO users
                               (id, name, email, password_hash, company_code,
                                is_admin, workday_hours, created_at)
                               VALUES (:id, :name, :email, :password_hash,
                                       :company_code, :is_admin, :workday_hours,
                                       :created_at)"""),
                        {
                            "id": u.id,
                            "name": u.name,
                            "email": u.email,
                            "password_hash": u.password_hash,
                            "company_code": u.company_code,
                            "is_admin": u.is_admin if u.is_admin else False,
                            "workday_hours": u.workday_hours if u.workday_hours else 8,
                            "created_at": u.created_at,
                        },
                    )
                stats["users"] = len(local_users)

            # -- WORK SESSIONS --------------------------------------------
            local_sessions = db.query(WorkSession).all()
            if local_sessions:
                ext_conn.execute(text("TRUNCATE TABLE work_sessions CASCADE"))
                for s in local_sessions:
                    ext_conn.execute(
                        text("""INSERT INTO work_sessions
                               (id, user_id, session_id, start_time, end_time,
                                elapsed_seconds, status, paused_at,
                                total_paused_seconds)
                               VALUES (:id, :user_id, :session_id, :start_time,
                                       :end_time, :elapsed_seconds, :status,
                                       :paused_at, :total_paused_seconds)"""),
                        {
                            "id": s.id,
                            "user_id": s.user_id,
                            "session_id": s.session_id,
                            "start_time": s.start_time,
                            "end_time": s.end_time,
                            "elapsed_seconds": s.elapsed_seconds or 0,
                            "status": s.status or "active",
                            "paused_at": s.paused_at,
                            "total_paused_seconds": s.total_paused_seconds or 0,
                        },
                    )
                stats["work_sessions"] = len(local_sessions)

            # -- SCREENSHOTS ----------------------------------------------
            local_screenshots = db.query(Screenshot).all()
            if local_screenshots:
                ext_conn.execute(text("TRUNCATE TABLE screenshots CASCADE"))
                for sc in local_screenshots:
                    ext_conn.execute(
                        text("""INSERT INTO screenshots
                               (id, user_id, session_id, image_path,
                                captured_at, synced)
                               VALUES (:id, :user_id, :session_id, :image_path,
                                       :captured_at, :synced)"""),
                        {
                            "id": sc.id,
                            "user_id": sc.user_id,
                            "session_id": sc.session_id,
                            "image_path": sc.image_path,
                            "captured_at": sc.captured_at,
                            "synced": sc.synced if sc.synced else False,
                        },
                    )
                stats["screenshots"] = len(local_screenshots)

            ext_conn.execute(text("SET session_replication_role = 'origin'"))

        ext_engine.dispose()

        return {
            "status": "ok",
            "message": "Data synced successfully",
            "synced_records": stats,
        }

    except Exception as e:
        ext_engine.dispose()
        raise HTTPException(status_code=500, detail=f"Sync failed: {str(e)}")
