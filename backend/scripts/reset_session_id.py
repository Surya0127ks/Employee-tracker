"""Utility script to reset the work session ID counter.

Use this only when you want to clear session history and restart session IDs from 1.
This does not modify the frontend app logic; it simply resets the database state.
"""

from sqlalchemy import text

from app.core.database import engine


def reset_work_session_id_counter() -> None:
    """Clear all work sessions and reset the PostgreSQL serial counter.

    The WorkSession.id column is an auto-incrementing integer managed by Postgres.
    When the table is emptied, the sequence must also be reset so the next row
    starts again at 1.
    """
    with engine.begin() as connection:
        # Remove all existing work session rows so the ID counter can restart.
        connection.execute(text("DELETE FROM work_sessions;"))

        # Reset the sequence backing the work_sessions.id primary key.
        # pg_get_serial_sequence returns the exact sequence object name for this table/column.
        connection.execute(
            text(
                "SELECT setval(pg_get_serial_sequence('work_sessions', 'id'), 1, false);"
            )
        )

    print("WorkSession IDs reset to start from 1.")


if __name__ == "__main__":
    reset_work_session_id_counter()
