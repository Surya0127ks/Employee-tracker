# PostgreSQL DB Setup

This project uses PostgreSQL through the `DATABASE_URL` environment variable. SQLite is intentionally not supported.

1. Install dependencies into your Python venv:

```powershell
venv\Scripts\activate
pip install -r requirements.txt
```

2. Set `DATABASE_URL` to a valid SQLAlchemy URL, for example:

```powershell
$env:DATABASE_URL = "postgresql+psycopg2://user:password@hostname:5432/dbname"
```

3. Run the DB connectivity test:

```powershell
python scripts/test_db_connection.py
```

Notes:

- The backend fails fast if `DATABASE_URL` is missing or points to SQLite.
- Ensure `psycopg2-binary` is installed (included in `requirements.txt`).
- Migrations are not bundled; create your schemas using the SQLAlchemy models or a migration tool (Alembic) if needed.
