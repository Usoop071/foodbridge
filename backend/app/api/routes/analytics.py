from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.db.session import get_db
from app.models import User
from app.services.analytics import build_analytics
from app.services.workflow import expire_overdue_listings

router = APIRouter(prefix="/analytics", tags=["analytics and impact"])


@router.get("/overview")
def analytics_overview(
    days: int = Query(default=30, ge=1, le=365),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    expire_overdue_listings(db)
    return build_analytics(db, user, days=days)
