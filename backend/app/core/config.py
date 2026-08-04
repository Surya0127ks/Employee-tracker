import os
from dotenv import load_dotenv
from pydantic import BaseModel, Field

load_dotenv()

def _get_database_url() -> str | None:
    value = os.getenv("DATABASE_URL")
    if value is None:
        return None
    return value.strip() or None

class Settings(BaseModel):
    DATABASE_URL: str | None = Field(default_factory=_get_database_url)
    SECRET_KEY: str = Field(default_factory=lambda: os.getenv("SECRET_KEY", "employee-tracker-local-secret").strip())
    PORT: int = Field(default_factory=lambda: int(os.getenv("PORT", "8010").strip()))
    HOST: str = Field(default_factory=lambda: os.getenv("HOST", "127.0.0.1").strip())

    @property
    def is_valid_postgres_url(self) -> bool:
        return bool(self.DATABASE_URL and self.DATABASE_URL.startswith("postgresql"))

settings = Settings()
