"""Clerk session verification and identity lookup helpers.

Session verification uses Clerk's official Python SDK (`clerk-backend-api`). When
CLERK_JWT_KEY is configured, verification is networkless; otherwise the SDK fetches
the instance JWKS using CLERK_SECRET_KEY. No custom token issuance or password
handling lives in this application.
"""
from __future__ import annotations

import logging
from dataclasses import dataclass
from typing import Any

from clerk_backend_api import Clerk
from clerk_backend_api.security import (
    AuthStatus,
    AuthenticateRequestOptions,
    authenticate_request,
)
from fastapi import Request

from app.core.config import get_settings

logger = logging.getLogger("app.clerk")


class ClerkError(Exception):
    pass


class ClerkNotConfiguredError(ClerkError):
    pass


class ClerkVerificationError(ClerkError):
    pass


class ClerkProfileError(ClerkError):
    pass


@dataclass(frozen=True)
class ClerkUserProfile:
    clerk_user_id: str
    email: str
    email_verified: bool
    full_name: str
    phone: str | None = None


def _authorized_parties() -> list[str] | None:
    parties = get_settings().clerk_authorized_party_list
    return parties or None


def verify_clerk_request(request: Request) -> dict[str, Any]:
    """Verify the Clerk session token on an incoming request and return its claims."""
    settings = get_settings()
    secret_key = settings.clerk_secret_key.strip()
    jwt_key = settings.clerk_jwt_key.strip()
    if not secret_key and not jwt_key:
        raise ClerkNotConfiguredError("Clerk authentication is not configured on the server.")

    options = AuthenticateRequestOptions(
        secret_key=secret_key or None,
        jwt_key=jwt_key or None,
        authorized_parties=_authorized_parties(),
    )
    state = authenticate_request(request, options)
    if state.status == AuthStatus.SIGNED_IN and state.payload:
        return state.payload

    reason = state.reason
    reason_name = getattr(reason, "name", "")
    if reason_name == "SESSION_TOKEN_MISSING":
        raise ClerkVerificationError("Authentication required")
    if reason_name == "SECRET_KEY_MISSING":
        raise ClerkNotConfiguredError("Clerk authentication is not configured on the server.")

    logger.info("Rejected Clerk session token: %s", getattr(reason, "value", reason))
    raise ClerkVerificationError("Invalid or expired session. Please sign in again.")


def _value(value: Any) -> Any:
    return getattr(value, "value", value)


def _primary_email(user: Any) -> tuple[str | None, bool]:
    addresses = list(getattr(user, "email_addresses", None) or [])
    primary_id = getattr(user, "primary_email_address_id", None)
    primary = next((item for item in addresses if getattr(item, "id", None) == primary_id), None)
    if primary is None and addresses:
        primary = addresses[0]
    if primary is None:
        return None, False

    email = str(getattr(primary, "email_address", "") or "").strip().lower()
    verification = getattr(primary, "verification", None)
    status = _value(getattr(verification, "status", None))
    verified = str(status or "").lower() == "verified"
    return (email or None), verified


def _phone(user: Any) -> str | None:
    numbers = list(getattr(user, "phone_numbers", None) or [])
    primary_id = getattr(user, "primary_phone_number_id", None)
    primary = next((item for item in numbers if getattr(item, "id", None) == primary_id), None)
    if primary is None and numbers:
        primary = numbers[0]
    if primary is None:
        return None
    value = str(getattr(primary, "phone_number", "") or "").strip()
    return value or None


def fetch_clerk_user_profile(clerk_user_id: str) -> ClerkUserProfile:
    """Load the canonical Clerk user (primary email, verification state, name, phone)."""
    settings = get_settings()
    secret_key = settings.clerk_secret_key.strip()
    if not secret_key:
        raise ClerkNotConfiguredError("CLERK_SECRET_KEY is required to load Clerk user profiles.")

    try:
        clerk = Clerk(bearer_auth=secret_key)
        user = clerk.users.get(user_id=clerk_user_id)
    except Exception as exc:  # pragma: no cover - network/SDK failures surface as 503
        logger.exception("Failed to load Clerk user %s", clerk_user_id)
        raise ClerkProfileError("Could not load your Clerk profile. Please try again.") from exc

    email, verified = _primary_email(user)
    if not email:
        raise ClerkProfileError("Your Clerk account needs a primary email address before you can use FoodBridge.")

    name_parts = [getattr(user, "first_name", None), getattr(user, "last_name", None)]
    full_name = " ".join(str(part).strip() for part in name_parts if part and str(part).strip())
    if not full_name:
        full_name = str(getattr(user, "username", None) or "").strip() or email.split("@", 1)[0]

    return ClerkUserProfile(
        clerk_user_id=str(getattr(user, "id", None) or clerk_user_id),
        email=email,
        email_verified=verified,
        full_name=full_name,
        phone=_phone(user),
    )
