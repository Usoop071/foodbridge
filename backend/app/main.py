from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from sqlalchemy.exc import IntegrityError

from app.api.router import api_router
from app.core.config import get_settings
from app.core.security import utcnow
from app.db.session import Base, SessionLocal, engine
from app.seed import seed_demo_data

settings = get_settings()


@asynccontextmanager
async def lifespan(app: FastAPI):
    # Import models so every table is registered before create_all.
    import app.models  # noqa: F401

    Base.metadata.create_all(bind=engine)
    if settings.seed_demo_data:
        with SessionLocal() as db:
            seed_demo_data(db)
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
    }


app.include_router(api_router, prefix="/api")
