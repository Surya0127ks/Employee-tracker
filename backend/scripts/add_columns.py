"""Add is_admin and workday_hours columns to users table."""

import sys
import os

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

from app.core.database import engine
from sqlalchemy import text

with engine.begin() as conn:
    conn.execute(
        text(
            "ALTER TABLE users ADD COLUMN IF NOT EXISTS is_admin BOOLEAN DEFAULT FALSE"
        )
    )
    conn.execute(
        text(
            "ALTER TABLE users ADD COLUMN IF NOT EXISTS workday_hours INTEGER DEFAULT 8"
        )
    )
    print("Columns added successfully")
