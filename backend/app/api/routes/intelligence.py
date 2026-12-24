from datetime import datetime, time, timedelta

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session, joinedload

from app.api.deps import get_current_user, require_roles
from app.core.security import utcnow
from app.db.session import get_db
from app.models import (
    FoodListing,
    ListingStatus,
    Organization,
    User,
    UserRole,
    WasteProcessingRecord,
)
from app.schemas.donation import WasteDecisionIn, WasteDecisionOut, WasteProcessingOut
from app.schemas.intelligence import ProcessingStatusIn, SurplusHistoryIn
from app.services.audit import log_audit
from app.services.foodcycle import assess_food
from app.services.prediction import forecast_organization, record_surplus_history
from app.services.serializers import processing_out

router = APIRouter(tags=["Intelligence"])


@router.get("/predictions/forecast")
def get_forecast(
    days_ahead: int = Query(default=1, ge=1, le=7),
    user: User = Depends(require_roles(UserRole.donor)),
    db: Session = Depends(get_db),
):
    org = db.get(Organization, user.organization_id)
    if org is None:
        raise HTTPException(status_code=400, detail="Your account is not linked to a donor organization")
    return forecast_organization(db, org, days_ahead=days_ahead)


@router.post("/predictions/history", status_code=201)
def log_surplus_history(payload: SurplusHistoryIn, user: User = Depends(require_roles(UserRole.donor)), db: Session = Depends(get_db)):
    if user.organization_id is None:
        raise HTTPException(status_code=400, detail="Your account is not linked to a donor organization")
    now = utcnow()
    target = payload.recorded_date or now.date()
    recorded_at = datetime.combine(target, time(0, 0))
    if recorded_at > datetime.combine(now.date(), time(0, 0)):
        raise HTTPException(status_code=422, detail="Surplus history cannot be recorded for a future date")
    if recorded_at < datetime.combine(now.date(), time(0, 0)) - timedelta(days=366):
        raise HTTPException(status_code=422, detail="Surplus history can only be recorded for the last 12 months")
    row = record_surplus_history(db, user.organization_id, payload.category.value, recorded_at, payload.unsold_kg, source="manual")
    log_audit(db, user.id, "surplus_history.recorded", "surplus_history", row.id, {"category": payload.category.value, "unsold_kg": payload.unsold_kg, "recorded_date": target.isoformat()})
    db.commit()
    return {
        "id": row.id,
        "category": row.category,
        "recorded_date": row.recorded_date.date().isoformat(),
        "unsold_kg": row.unsold_kg,
        "message": "Unsold inventory recorded. Refresh the forecast to see it reflected in WasteWise.",
    }


@router.post("/foodcycle/assess", response_model=WasteDecisionOut)
def assess(payload: WasteDecisionIn, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    listing = None
    if payload.listing_id is not None:
        listing = (
            db.query(FoodListing)
            .options(joinedload(FoodListing.organization))
            .filter(FoodListing.id == payload.listing_id)
            .first()
        )
        if listing is None:
            raise HTTPException(status_code=404, detail="Listing not found")
        if user.role == UserRole.donor and listing.organization_id != user.organization_id and user.role != UserRole.admin:
            raise HTTPException(status_code=403, detail="You can only assess your own organization's listings")
        if user.role == UserRole.recipient and listing.status == ListingStatus.withdrawn:
            raise HTTPException(status_code=404, detail="Listing not found")
        if payload.category != listing.category:
            raise HTTPException(status_code=422, detail="Assessment category must match the listing category")
    result = assess_food(payload, listing)
    return WasteDecisionOut(**result)


@router.get("/foodcycle/processing", response_model=list[WasteProcessingOut])
def list_processing_records(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    if user.role not in (UserRole.donor, UserRole.admin):
        raise HTTPException(status_code=403, detail="Waste-processing records are visible to donors and administrators")
    query = db.query(WasteProcessingRecord).options(joinedload(WasteProcessingRecord.listing).joinedload(FoodListing.organization))
    if user.role == UserRole.donor:
        query = query.join(FoodListing, FoodListing.id == WasteProcessingRecord.listing_id).filter(FoodListing.organization_id == user.organization_id)
    rows = query.order_by(WasteProcessingRecord.recorded_at.desc()).limit(200).all()
    return [processing_out(row) for row in rows]


@router.patch("/foodcycle/processing/{record_id}", response_model=WasteProcessingOut)
def update_processing_status(record_id: int, payload: ProcessingStatusIn, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    record = (
        db.query(WasteProcessingRecord)
        .options(joinedload(WasteProcessingRecord.listing).joinedload(FoodListing.organization))
        .filter(WasteProcessingRecord.id == record_id)
        .first()
    )
    if record is None:
        raise HTTPException(status_code=404, detail="Processing record not found")
    if user.role != UserRole.admin and not (user.role == UserRole.donor and record.listing.organization_id == user.organization_id):
        raise HTTPException(status_code=403, detail="You cannot update this processing record")
    record.status = payload.status
    if payload.notes is not None:
        record.notes = payload.notes.strip() or None
    record.processed_at = utcnow() if payload.status == "processed" else None
    log_audit(db, user.id, "waste_processing.updated", "waste_processing_record", record.id, {"status": payload.status})
    db.commit()
    db.refresh(record)
    return processing_out(record)
