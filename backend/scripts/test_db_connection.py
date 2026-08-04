"""Test script to verify PostgreSQL connection using DATABASE_URL env var.

Usage:
  python scripts/test_db_connection.py

It reads DATABASE_URL from the environment and attempts to connect and run a
simple query. SQLite URLs are rejected so local tests match production behavior.
"""

import os
import sys
from dotenv import load_dotenv
from sqlalchemy import create_engine, text

load_dotenv()

DATABASE_URL = os.getenv("DATABASE_URL")

if not DATABASE_URL:
    print("DB connection failed: DATABASE_URL is required.")
    sys.exit(2)

if DATABASE_URL.startswith("sqlite"):
    print("DB connection failed: SQLite is not supported. Use PostgreSQL.")
    sys.exit(2)

if not DATABASE_URL.startswith(("postgresql://", "postgresql+psycopg2://")):
    print("DB connection failed: DATABASE_URL must be a PostgreSQL URL.")
    sys.exit(2)

print(f"Using DATABASE_URL={DATABASE_URL}")

try:
    engine = create_engine(DATABASE_URL, pool_pre_ping=True)
    with engine.connect() as conn:
        result = conn.execute(text("SELECT 1"))
        print("DB connection successful, SELECT 1 =>", list(result))
except Exception as e:
    print("DB connection failed:", e)
    sys.exit(2)

print("DB connectivity test passed")
