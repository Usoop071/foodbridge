import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from sqlalchemy import inspect, text
from sqlalchemy.exc import IntegrityError

from app.api.router import api_router
from app.core.config import get_settings
from app.core.security import utcnow
from app.db.session import Base, engine

settings = get_settings()
logger = logging.getLogger("app.main")


def _ensure_schema_compatibility() -> None:
    """Apply tiny additive migrations for existing local SQLite/Postgres databases.

    `create_all` creates new tables but does not add columns to existing ones.
    """
    inspector = inspect(engine)
    if "users" not in inspector.get_table_names():
        return
    columns = {column["name"] for column in inspector.get_columns("users")}
    if "clerk_user_id" not in columns:
        with engine.begin() as connection:
            connection.execute(text("ALTER TABLE users ADD COLUMN clerk_user_id VARCHAR(255)"))
            connection.execute(
                text("CREATE UNIQUE INDEX IF NOT EXISTS ix_users_clerk_user_id ON users (clerk_user_id)")
            )
        logger.info("Added clerk_user_id column to existing users table.")
    # Remove the legacy demo flag columns from older databases. Demo seeding is gone.
    inspector = inspect(engine)
    for table in ("organizations", "food_listings"):
        if table not in inspector.get_table_names():
            continue
        columns = {column["name"] for column in inspector.get_columns(table)}
        if "is_demo" in columns:
            with engine.begin() as connection:
                connection.execute(text(f"ALTER TABLE {table} DROP COLUMN is_demo"))
            logger.info("Dropped legacy is_demo column from %s.", table)


@asynccontextmanager
async def lifespan(app: FastAPI):
    # Import models so every table is registered before create_all.
    import app.models  # noqa: F401

    Base.metadata.create_all(bind=engine)
    _ensure_schema_compatibility()
    if not settings.clerk_configured:
        logger.warning("Clerk authentication is not configured. Set CLERK_SECRET_KEY in backend/.env.")
    yield


app = FastAPI(
    title="FoodBridge API",
    description="Intelligent food rescue and waste management platform API.",
    version="1.0.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origin_list,
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.middleware("http")
async def security_headers(request: Request, call_next):
    response = await call_next(request)
    response.headers.setdefault("X-Content-Type-Options", "nosniff")
    response.headers.setdefault("X-Frame-Options", "DENY")
    response.headers.setdefault("Referrer-Policy", "no-referrer")
    response.headers.setdefault("Permissions-Policy", "camera=(), microphone=(), geolocation=(self)")
    if request.url.path.startswith(("/api/auth", "/api/profile")):
        response.headers.setdefault("Cache-Control", "no-store")
    if settings.is_production:
        response.headers.setdefault("Strict-Transport-Security", "max-age=63072000; includeSubDomains")
    return response


@app.exception_handler(IntegrityError)
async def integrity_error_handler(request: Request, exc: IntegrityError):
    # Keep database internals out of API responses.
    return JSONResponse(
        status_code=409,
        content={"detail": "The request conflicts with existing data or a database constraint. Refresh and try again."},
    )


@app.get("/api/health")
def health():
    return {
        "status": "ok",
        "service": "FoodBridge API",
        "time": utcnow().isoformat() + "Z",
        "database": "postgresql" if settings.database_url.startswith("postgres") else "sqlite",
        "routing_mode": settings.routing_mode,
        "clerk_configured": settings.clerk_configured,
    }


app.include_router(api_router, prefix="/api")
