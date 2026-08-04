import importlib
import sys


def test_database_requires_postgresql_url(monkeypatch):
    monkeypatch.setenv("DATABASE_URL", "")
    sys.modules.pop("app.core.database", None)
    sys.modules.pop("app.core.config", None)

    try:
        importlib.import_module("app.core.database")
    except RuntimeError as exc:
        assert "DATABASE_URL" in str(exc)
    else:
        raise AssertionError("Expected a RuntimeError when DATABASE_URL is missing")


def test_database_rejects_sqlite_url(monkeypatch):
    monkeypatch.setenv("DATABASE_URL", "sqlite:///tmp/test.db")
    sys.modules.pop("app.core.database", None)
    sys.modules.pop("app.core.config", None)

    try:
        importlib.import_module("app.core.database")
    except RuntimeError as exc:
        assert "postgresql" in str(exc).lower()
    else:
        raise AssertionError("Expected a RuntimeError when DATABASE_URL is sqlite")
