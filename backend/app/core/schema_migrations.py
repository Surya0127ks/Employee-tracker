from sqlalchemy import inspect, text


def ensure_runtime_schema(engine) -> None:
    inspector = inspect(engine)

    if "work_sessions" in inspector.get_table_names():
        _ensure_column(engine, inspector, "work_sessions", "user_id")
        _ensure_column(engine, inspector, "work_sessions", "session_id", "TEXT")
        _ensure_text_column(engine, inspector, "work_sessions", "session_id")
        _ensure_column(engine, inspector, "work_sessions", "start_time", "TIMESTAMP")
        _ensure_column(engine, inspector, "work_sessions", "end_time", "TIMESTAMP")
        _ensure_column(engine, inspector, "work_sessions", "elapsed_seconds")
        _ensure_column(engine, inspector, "work_sessions", "status", "TEXT")
        _ensure_column(engine, inspector, "work_sessions", "paused_at", "TIMESTAMP")
        _ensure_column(engine, inspector, "work_sessions", "total_paused_seconds")
        _backfill_work_sessions(engine)

    if "screenshots" in inspector.get_table_names():
        _ensure_column(engine, inspector, "screenshots", "user_id")
        _ensure_column(engine, inspector, "screenshots", "session_id", "TEXT")
        _ensure_text_column(engine, inspector, "screenshots", "session_id")
        _ensure_column(engine, inspector, "screenshots", "image_path", "TEXT")
        _ensure_column(engine, inspector, "screenshots", "captured_at", "TIMESTAMP")
        _ensure_column(engine, inspector, "screenshots", "synced", "BOOLEAN")

    if "users" in inspector.get_table_names():
        _ensure_column(engine, inspector, "users", "company_code", "TEXT")
        _ensure_column(engine, inspector, "users", "is_admin", "BOOLEAN")
        _ensure_column(engine, inspector, "users", "admin_level", "INTEGER")
        _ensure_column(engine, inspector, "users", "workday_hours", "INTEGER")


def _ensure_column(
    engine,
    inspector,
    table_name: str,
    column_name: str,
    column_type: str = "INTEGER",
) -> None:
    columns = {column["name"] for column in inspector.get_columns(table_name)}
    if column_name in columns:
        return

    with engine.begin() as connection:
        connection.execute(
            text(f"ALTER TABLE {table_name} ADD COLUMN {column_name} {column_type}")
        )


def _ensure_text_column(engine, inspector, table_name: str, column_name: str) -> None:
    if engine.dialect.name != "postgresql":
        return

    columns = {column["name"]: column for column in inspector.get_columns(table_name)}
    column = columns.get(column_name)
    if not column:
        return

    try:
        if column["type"].python_type is str:
            return
    except NotImplementedError:
        pass

    with engine.begin() as connection:
        connection.execute(
            text(
                f"ALTER TABLE {table_name} "
                f"ALTER COLUMN {column_name} TYPE TEXT "
                f"USING {column_name}::TEXT"
            )
        )


def _backfill_work_sessions(engine) -> None:
    with engine.begin() as connection:
        connection.execute(
            text(
                "UPDATE work_sessions "
                "SET session_id = CAST(id AS TEXT) "
                "WHERE session_id IS NULL"
            )
        )
        connection.execute(
            text(
                "UPDATE work_sessions "
                "SET elapsed_seconds = 0 "
                "WHERE elapsed_seconds IS NULL"
            )
        )
        connection.execute(
            text(
                "UPDATE work_sessions "
                "SET total_paused_seconds = 0 "
                "WHERE total_paused_seconds IS NULL"
            )
        )
        connection.execute(
            text(
                "UPDATE work_sessions " "SET status = 'active' " "WHERE status IS NULL"
            )
        )
