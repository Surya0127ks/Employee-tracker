"""Make the first registered user an admin using the configured PostgreSQL database."""

import sys
import os

from dotenv import load_dotenv

load_dotenv()
sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

DATABASE_URL = os.getenv("DATABASE_URL", "").strip()
if not DATABASE_URL:
    raise RuntimeError("DATABASE_URL must be set to a PostgreSQL connection string")
if not DATABASE_URL.startswith("postgresql"):
    raise RuntimeError(
        "DATABASE_URL must be a PostgreSQL connection string. SQLite is not supported"
    )

os.environ["DATABASE_URL"] = DATABASE_URL

from app.core.database import SessionLocal
from app.models.user import User


def make_first_user_admin():
    db = SessionLocal()
    try:
        user = db.query(User).order_by(User.id).first()
        if not user:
            print("No users found.")
            return
        user.is_admin = True
        user.workday_hours = 8
        db.commit()
        print(f"✅ User '{user.name}' ({user.email}) is now an admin.")
        print(f"   Workday hours set to: {user.workday_hours}")
        print(f"\n   Login on the app using email: {user.email}")
    finally:
        db.close()


if __name__ == "__main__":
    make_first_user_admin()
