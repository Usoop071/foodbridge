from __future__ import annotations

from collections.abc import Callable
from typing import Any

from fastapi import Depends, HTTPException, Request, status
from sqlalchemy import func
from sqlalchemy.orm import Session, joinedload

from app.core import clerk as clerk_service
from app.db.session import get_db
from app.models import User, UserRole


def _unauthorized(detail: str) -> HTTPException:
    return HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail=detail,
        headers={"WWW-Authenticate": "Bearer"},
    )


def _service_unavailable(detail: str) -> HTTPException:
    return HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=detail)


def get_clerk_claims(request: Request) -> dict[str, Any]:
    """Verify the Clerk session token from the Authorization header."""
    try:
        return clerk_service.verify_clerk_request(request)
    except clerk_service.ClerkNotConfiguredError as exc:
        raise _service_unavailable(str(exc)) from exc
    except clerk_service.ClerkVerificationError as exc:
        raise _unauthorized(str(exc)) from exc


def _load_user(db: Session, user_id: int) -> User | None:
    return (
        db.query(User)
        .options(joinedload(User.organization), joinedload(User.volunteer_profile))
        .filter(User.id == user_id)
        .first()
    )


def resolve_current_user(claims: dict[str, Any], db: Session) -> User:
    """Map a verified Clerk identity to its FoodBridge profile.

    Existing profiles are linked once by their verified Clerk email. New Clerk
    identities without a FoodBridge profile are sent through onboarding.
    """
    clerk_user_id = str(claims.get("sub") or "").strip()
    if not clerk_user_id:
        raise _unauthorized("Invalid or expired session. Please sign in again.")

    user = (
        db.query(User)
        .options(joinedload(User.organization), joinedload(User.volunteer_profile))
        .filter(User.clerk_user_id == clerk_user_id)
        .first()
    )
    if user is None:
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

        existing = (
            db.query(User)
            .filter(func.lower(User.email) == profile.email.lower())
            .first()
        )
        if existing is not None:
            linked_id = (existing.clerk_user_id or "").strip()
            if linked_id and linked_id != clerk_user_id:
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail="This email address is already linked to a different sign-in account.",
                )
            if not linked_id:
                existing.clerk_user_id = clerk_user_id
                db.commit()
            user = _load_user(db, existing.id)
        else:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Complete your FoodBridge profile to continue.",
            )

    if user is None:
        raise _unauthorized("Account not found")
    if not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="This account has been deactivated. Contact a platform administrator.",
        )
    return user


def get_current_user(
    claims: dict[str, Any] = Depends(get_clerk_claims),
    db: Session = Depends(get_db),
) -> User:
    return resolve_current_user(claims, db)


def require_roles(*roles: UserRole) -> Callable:
    allowed = set(roles)

    def dependency(user: User = Depends(get_current_user)) -> User:
        if user.role not in allowed:
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="You do not have permission to perform this action")
        return user

    return dependency
