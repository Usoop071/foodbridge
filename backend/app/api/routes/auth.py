from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import func
from sqlalchemy.orm import Session, joinedload

from app.api.deps import get_current_user
from app.core.security import create_access_token, hash_password, verify_password
from app.db.session import get_db
from app.models import (
    DonorProfile,
    NotificationType,
    Organization,
    OrganizationType,
    RecipientProfile,
    User,
    UserRole,
    VerificationStatus,
    VolunteerProfile,
)
from app.schemas.auth import LoginIn, RegisterIn, TokenOut, UserOut
from app.services.audit import log_audit, notify_admins, notify_user
from app.services.serializers import user_out

router = APIRouter(prefix="/auth", tags=["authentication"])

VALID_CATEGORIES = {"bakery", "prepared", "produce", "dairy", "grains", "packaged", "other"}


def _clean_categories(values: list[str] | None) -> list[str]:
    return [item for item in dict.fromkeys(values or []) if item in VALID_CATEGORIES]


@router.post("/register", response_model=TokenOut, status_code=status.HTTP_201_CREATED)
def register(payload: RegisterIn, db: Session = Depends(get_db)):
    email = payload.email.lower().strip()
    if db.query(User).filter(func.lower(User.email) == email).first():
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="An account with this email already exists")

    if payload.role in ("donor", "recipient"):
        org_type = OrganizationType.business if payload.role == "donor" else OrganizationType.ngo
        org = Organization(
            name=payload.organization_name.strip(),
            org_type=org_type,
            description=(payload.organization_description or "").strip() or None,
            contact_email=email,
            contact_phone=payload.phone,
            address=payload.address.strip(),
            area=payload.area.strip(),
            city=(payload.city or "Kathmandu").strip(),
            latitude=payload.latitude,
            longitude=payload.longitude,
            verification_status=VerificationStatus.pending,
        )
        db.add(org)
        db.flush()
        if payload.role == "donor":
            categories = _clean_categories(payload.food_categories) or ["bakery", "prepared"]
            db.add(
                DonorProfile(
                    organization_id=org.id,
                    business_type=payload.business_type.strip(),
                    food_categories=categories,
                    operating_hours=payload.operating_hours,
                )
            )
        else:
            db.add(
                RecipientProfile(
                    organization_id=org.id,
                    contact_person=payload.contact_person or payload.full_name,
                    accepted_categories=_clean_categories(payload.accepted_categories),
                    storage_capacity_kg=payload.storage_capacity_kg or 0,
                    has_refrigeration=bool(payload.has_refrigeration),
                    refrigeration_capacity_kg=payload.refrigeration_capacity_kg,
                    operating_hours=payload.operating_hours,
                )
            )
    else:
        org = None

    user = User(
        email=email,
        password_hash=hash_password(payload.password),
        full_name=payload.full_name.strip(),
        phone=payload.phone,
        role=UserRole(payload.role),
        organization_id=org.id if org else None,
    )
    db.add(user)
    db.flush()

    if payload.role == "volunteer":
        db.add(
            VolunteerProfile(
                user_id=user.id,
                vehicle_type=payload.vehicle_type or "motorbike",
                max_capacity_kg=payload.max_capacity_kg or 20,
                service_areas=payload.service_areas or ["Kathmandu"],
                base_latitude=payload.base_latitude if payload.base_latitude is not None else 27.7172,
                base_longitude=payload.base_longitude if payload.base_longitude is not None else 85.3240,
            )
        )

    log_audit(db, user.id, "auth.registered", "user", user.id, {"role": payload.role, "organization_id": org.id if org else None})
    notify_user(
        db,
        user.id,
        NotificationType.system,
        "Welcome to FoodBridge",
        "Your account is ready."
        + (" An administrator must verify your organization before you can publish or request donations." if org else " Check available collection assignments when you are ready to help."),
        "/settings",
    )
    if org is not None:
        notify_admins(
            db,
            NotificationType.moderation,
            "New organization awaiting verification",
            f"{org.name} registered as {org_type.value}. Review its details in the admin verification queue.",
            "/admin?tab=verification",
        )
    db.commit()

    # Reload with relationships for a complete user response.
    user = (
        db.query(User)
        .options(joinedload(User.organization), joinedload(User.volunteer_profile))
        .filter(User.id == user.id)
        .first()
    )
    token, expires = create_access_token(str(user.id), user.role.value)
    return TokenOut(access_token=token, expires_in=expires, user=user_out(user))


@router.post("/login", response_model=TokenOut)
def login(payload: LoginIn, db: Session = Depends(get_db)):
    user = (
        db.query(User)
        .options(joinedload(User.organization), joinedload(User.volunteer_profile))
        .filter(func.lower(User.email) == payload.email.lower().strip())
        .first()
    )
    if user is None or not verify_password(payload.password, user.password_hash):
        # Same response for unknown email and wrong password.
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid email or password")
    if not user.is_active:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="This account has been deactivated. Contact a platform administrator.")
    log_audit(db, user.id, "auth.login", "user", user.id, {"role": user.role.value})
    db.commit()
    token, expires = create_access_token(str(user.id), user.role.value)
    return TokenOut(access_token=token, expires_in=expires, user=user_out(user))


@router.get("/me", response_model=UserOut)
def me(user: User = Depends(get_current_user)):
    return user_out(user)
