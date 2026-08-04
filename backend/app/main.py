from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.controllers.health_controller import health_check
from app.core.database import Base, engine
from app.core.schema_migrations import ensure_runtime_schema

from app.api.routes import tracking
from app.api.routes import screenshots
from app.api.routes import auth
from app.api.routes import admin
from app.api.routes import external_db

from app.models.work_session import WorkSession
from app.models.screenshot import Screenshot
from app.models.user import User

Base.metadata.create_all(bind=engine)
ensure_runtime_schema(engine)

# Backend entrypoint: configure FastAPI, CORS, and include application routers.
app = FastAPI()

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


app.include_router(auth.router, prefix="/auth", tags=["Auth"])

app.include_router(tracking.router, prefix="/tracking", tags=["Tracking"])

app.include_router(screenshots.router, prefix="/screenshots", tags=["Screenshots"])

app.include_router(admin.router, prefix="/admin", tags=["Admin"])
app.include_router(external_db.router, prefix="/admin", tags=["Admin"])


@app.get("/")
def root():
    return health_check()


@app.get("/health")
def health():
    """Health check endpoint for network monitoring."""
    return {"status": "ok", "message": "Employee Tracker API Running"}
