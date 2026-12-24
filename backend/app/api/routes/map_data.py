from fastapi import APIRouter, Depends, Query
from sqlalchemy import func
from sqlalchemy.orm import Session, joinedload

from app.api.deps import get_current_user
from app.core.security import utcnow
from app.db.session import get_db
from app.models import (
    FoodListing,
    ListingStatus,
    Organization,
    OrganizationType,
    User,
    VerificationStatus,
    WasteProcessingRecord,
)
from app.services.workflow import expire_overdue_listings

router = APIRouter(tags=["ShareShelf & public impact"])


@router.get("/map/data")
def map_data(
    category: str | None = Query(default=None),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    expire_overdue_listings(db)
    now = utcnow()
    listing_query = (
        db.query(FoodListing)
        .options(joinedload(FoodListing.organization))
        .join(Organization, Organization.id == FoodListing.organization_id)
        .filter(
            FoodListing.status == ListingStatus.available,
            FoodListing.safe_deadline > now,
            Organization.verification_status == VerificationStatus.verified,
        )
    )
    if category:
        listing_query = listing_query.filter(FoodListing.category == category)
    listings = listing_query.order_by(FoodListing.safe_deadline.asc()).limit(300).all()

    orgs = (
        db.query(Organization)
        .filter(Organization.verification_status == VerificationStatus.verified)
        .order_by(Organization.name.asc())
        .all()
    )
    return {
        "generated_at": now,
        "listings": [
            {
                "id": l.id,
                "title": l.title,
                "description": l.description,
                "category": l.category.value,
                "quantity_kg": l.quantity_kg,
                "storage_type": l.storage_type.value,
                "requires_refrigeration": l.requires_refrigeration,
                "safe_deadline": l.safe_deadline.isoformat() + "Z",
                "pickup_area": l.pickup_area,
                "latitude": l.latitude,
                "longitude": l.longitude,
                "is_demo": l.is_demo,
                "organization": {
                    "id": l.organization.id,
                    "name": l.organization.name,
                    "area": l.organization.area,
                    "is_demo": l.organization.is_demo,
                },
            }
            for l in listings
        ],
        "organizations": [
            {
                "id": o.id,
                "name": o.name,
                "org_type": o.org_type.value,
                "area": o.area,
                "address": o.address,
                "latitude": o.latitude,
                "longitude": o.longitude,
                "is_demo": o.is_demo,
            }
            for o in orgs
        ],
        "note": "Only verified organizations and currently available, unexpired donations are shown. Demo records are labelled is_demo.",
    }


@router.get("/public/impact")
def public_impact(db: Session = Depends(get_db)):
    now = utcnow()
    completed = (
        db.query(FoodListing)
        .options(joinedload(FoodListing.organization))
        .filter(FoodListing.status == ListingStatus.completed, FoodListing.completed_at.isnot(None))
        .all()
    )
    completed_kg = round(sum(l.quantity_kg for l in completed), 1)
    demo_completed_kg = round(sum(l.quantity_kg for l in completed if l.is_demo), 1)
    real_completed_kg = round(completed_kg - demo_completed_kg, 1)
    redirected_kg = round(
        float(
            db.query(func.coalesce(func.sum(WasteProcessingRecord.quantity_kg), 0.0))
            .join(FoodListing, FoodListing.id == WasteProcessingRecord.listing_id)
            .filter(WasteProcessingRecord.status.in_(["recorded", "received", "processed"]))
            .scalar()
            or 0.0
        ),
        1,
    )
    active = (
        db.query(FoodListing)
        .options(joinedload(FoodListing.organization))
        .join(Organization, Organization.id == FoodListing.organization_id)
        .filter(
            FoodListing.status == ListingStatus.available,
            FoodListing.safe_deadline > now,
            Organization.verification_status == VerificationStatus.verified,
        )
        .order_by(FoodListing.safe_deadline.asc())
        .all()
    )
    verified_ngos = db.query(func.count(Organization.id)).filter(Organization.org_type == OrganizationType.ngo, Organization.verification_status == VerificationStatus.verified).scalar() or 0
    verified_businesses = db.query(func.count(Organization.id)).filter(Organization.org_type == OrganizationType.business, Organization.verification_status == VerificationStatus.verified).scalar() or 0
    return {
        "generated_at": now,
        "distributed_kg": completed_kg,
        "meals_equivalent": int(round(completed_kg / 0.5)),
        "meal_assumption": "Estimated meals use 0.5 kg of food per meal.",
        "redirected_kg": redirected_kg,
        "completed_donations": len(completed),
        "active_listings": len(active),
        "verified_ngos": int(verified_ngos),
        "verified_businesses": int(verified_businesses),
        "demo_completed_kg": demo_completed_kg,
        "real_completed_kg": real_completed_kg,
        "includes_demo_data": demo_completed_kg > 0,
        "active_listing_preview": [
            {
                "id": l.id,
                "title": l.title,
                "category": l.category.value,
                "quantity_kg": l.quantity_kg,
                "area": l.pickup_area,
                "safe_deadline": l.safe_deadline.isoformat() + "Z",
                "donor_name": l.organization.name,
                "is_demo": l.is_demo,
            }
            for l in active[:3]
        ],
        "note": "Figures are computed live from FoodBridge records. Completed/demo split is shown so seeded demo data is never presented as real-world impact.",
    }
