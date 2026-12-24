from fastapi import APIRouter

from app.api.routes import (
    admin,
    analytics,
    auth,
    intelligence,
    listings,
    map_data,
    notifications,
    profile,
    requests,
    routing,
)

api_router = APIRouter()
api_router.include_router(auth.router)
api_router.include_router(profile.router)
api_router.include_router(listings.router)
api_router.include_router(requests.router)
api_router.include_router(routing.router)
api_router.include_router(intelligence.router)
api_router.include_router(analytics.router)
api_router.include_router(notifications.router)
api_router.include_router(admin.router)
api_router.include_router(map_data.router)
