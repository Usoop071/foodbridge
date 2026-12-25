from typing import Any

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import func
from sqlalchemy.orm import Session, joinedload

from app.api.deps import get_clerk_claims, get_current_user
from app.core import clerk as clerk_service
from app.core.security import UNUSED_PASSWORD_HASH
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
from app.schemas.auth import RegisterIn, UserOut
from app.services.audit import log_audit, notify_admins, notify_user
from app.services.serializers import user_out

router = APIRouter(prefix="/auth", tags=["authentication"])

VALID_CATEGORIES = {"bakery", "prepared", "produce", "dairy", "grains", "packaged", "other"}


def _clean_categories(values: list[str] | None) -> list[str]:
    return [item for item in dict.fromkeys(values or []) if item in VALID_CATEGORIES]


def _service_unavailable(detail: str) -> HTTPException:
    return HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=detail)


@router.post("/register", response_model=UserOut, status_code=status.HTTP_201_CREATED)
def register(
    payload: RegisterIn,
    claims: dict[str, Any] = Depends(get_clerk_claims),
    db: Session = Depends(get_db),
):
    """Complete FoodBridge onboarding for a verified Clerk identity.

    The Clerk session token proves identity; email and name are loaded from Clerk.
    This endpoint only creates the local role/organization profile.
    """
    clerk_user_id = str(claims.get("sub") or "").strip()
    if not clerk_user_id:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired session. Please sign in again.",
            headers={"WWW-Authenticate": "Bearer"},
        )

    linked = db.query(User).filter(User.clerk_user_id == clerk_user_id).first()
    if linked is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="A FoodBridge profile already exists for this account.",
        )

    try:
        profile = clerk_service.fetch_clerk_user_profile(clerk_user_id)
    except clerk_service.ClerkNotConfiguredError as exc:
        raise _service_unavailable(str(exc)) from exc
    except clerk_service.ClerkProfileError as exc:
        raise _service_unavailable(str(exc)) from exc

    if not profile.email_verified:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Verify your email address with Clerk before continuing.",
        )

    existing = db.query(User).filter(func.lower(User.email) == profile.email.lower()).first()
    if existing is not None:
        linked_id = (existing.clerk_user_id or "").strip()
        if not linked_id:
            # The verified Clerk email matches a seeded or pre-Clerk profile; link it once.
            existing.clerk_user_id = clerk_user_id
            db.commit()
        elif linked_id != clerk_user_id:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="This email address is already linked to a different sign-in account.",
            )
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="A FoodBridge profile already exists for this email. Refresh to continue.",
        )

    email = profile.email.lower()

    if payload.role in ("donor", "recipient"):
        org_type = OrganizationType.business if payload.role == "donor" else OrganizationType.ngo
        org = Organization(
            name=payload.organization_name.strip(),
            org_type=org_type,
            description=(payload.organization_description or "").strip() or None,
            contact_email=email,
            contact_phone=payload.phone or profile.phone,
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
                    contact_person=payload.contact_person or payload.full_name.strip(),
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
        clerk_user_id=clerk_user_id,
        password_hash=UNUSED_PASSWORD_HASH,
        full_name=payload.full_name.strip(),
        phone=payload.phone or profile.phone,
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

    log_audit(
        db,
        user.id,
        "profile.created",
        "user",
        user.id,
        {"role": payload.role, "organization_id": org.id if org else None},
    )
    notify_user(
        db,
        user.id,
        NotificationType.system,
        "Welcome to FoodBridge",
        "Your account is ready."
        + (
            " An administrator must verify your organization before you can publish or request donations."
            if org
            else " Check available collection assignments when you are ready to help."
        ),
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

    user = (
        db.query(User)
        .options(joinedload(User.organization), joinedload(User.volunteer_profile))
        .filter(User.id == user.id)
        .first()
    )
    return user_out(user)


@router.get("/me", response_model=UserOut)
def me(user: User = Depends(get_current_user)):
    return user_out(user)
