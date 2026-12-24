from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session, joinedload

from app.api.deps import get_current_user
from app.core.security import hash_password, verify_password
from app.db.session import get_db
from app.models import DonorProfile, Organization, RecipientProfile, User, UserRole
from app.schemas.auth import ChangePasswordIn, ProfileOut, ProfileUpdateIn
from app.services.audit import log_audit
from app.services.serializers import org_full, user_out

router = APIRouter(prefix="/profile", tags=["profile"])

VALID_CATEGORIES = {"bakery", "prepared", "produce", "dairy", "grains", "packaged", "other"}


def _build_profile(db: Session, user: User) -> ProfileOut:
    loaded = (
        db.query(User)
        .options(joinedload(User.organization), joinedload(User.volunteer_profile))
        .filter(User.id == user.id)
        .first()
    )
    org_payload = None
    if loaded.organization is not None:
        org = (
            db.query(Organization)
            .options(joinedload(Organization.donor_profile), joinedload(Organization.recipient_profile))
            .filter(Organization.id == loaded.organization_id)
            .first()
        )
        org_payload = org_full(org)
    return ProfileOut(user=user_out(loaded), organization=org_payload, volunteer_profile=loaded.volunteer_profile)


@router.get("", response_model=ProfileOut)
def get_profile(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return _build_profile(db, user)


@router.put("", response_model=ProfileOut)
def update_profile(payload: ProfileUpdateIn, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    if payload.full_name is not None:
        user.full_name = payload.full_name.strip()
    if payload.phone is not None:
        user.phone = payload.phone.strip() or None

    if user.role in (UserRole.donor, UserRole.recipient) and user.organization_id is not None:
        org = db.get(Organization, user.organization_id)
        for field in ("description", "contact_phone", "address", "area"):
            value = getattr(payload, field)
            if value is not None:
                setattr(org, field, value.strip() or None if field in ("description", "contact_phone") else value.strip())
        if user.role == UserRole.donor:
            profile = db.query(DonorProfile).filter(DonorProfile.organization_id == org.id).first()
            if profile:
                if payload.operating_hours is not None:
                    profile.operating_hours = payload.operating_hours.strip() or None
                if payload.pickup_instructions is not None:
                    profile.pickup_instructions = payload.pickup_instructions.strip() or None
                if payload.food_categories is not None:
                    cleaned = [c for c in dict.fromkeys(payload.food_categories) if c in VALID_CATEGORIES]
                    if not cleaned:
                        raise HTTPException(status_code=422, detail="Select at least one food category")
                    profile.food_categories = cleaned
        else:
            profile = db.query(RecipientProfile).filter(RecipientProfile.organization_id == org.id).first()
            if profile:
                if payload.operating_hours is not None:
                    profile.operating_hours = payload.operating_hours.strip() or None
                if payload.accepted_categories is not None:
                    cleaned = [c for c in dict.fromkeys(payload.accepted_categories) if c in VALID_CATEGORIES]
                    if not cleaned:
                        raise HTTPException(status_code=422, detail="Select at least one accepted food category")
                    profile.accepted_categories = cleaned
                if payload.storage_capacity_kg is not None:
                    profile.storage_capacity_kg = payload.storage_capacity_kg
                if payload.has_refrigeration is not None:
                    profile.has_refrigeration = payload.has_refrigeration
                if payload.refrigeration_capacity_kg is not None:
                    profile.refrigeration_capacity_kg = payload.refrigeration_capacity_kg

    if user.role == UserRole.volunteer and user.volunteer_profile is not None:
        vp = user.volunteer_profile
        for field in ("vehicle_type", "max_capacity_kg", "service_areas", "base_latitude", "base_longitude", "is_available"):
            value = getattr(payload, field)
            if value is not None:
                setattr(vp, field, value)

    log_audit(db, user.id, "profile.updated", "user", user.id, {"fields": sorted(payload.model_dump(exclude_none=True).keys())})
    db.commit()
    return _build_profile(db, user)


@router.post("/password")
def change_password(payload: ChangePasswordIn, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    if not verify_password(payload.current_password, user.password_hash):
        raise HTTPException(status_code=400, detail="Current password is incorrect")
    if verify_password(payload.new_password, user.password_hash):
        raise HTTPException(status_code=400, detail="New password must be different from the current password")
    user.password_hash = hash_password(payload.new_password)
    log_audit(db, user.id, "auth.password_changed", "user", user.id)
    db.commit()
    return {"message": "Password updated successfully"}
