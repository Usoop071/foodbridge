import atexit
import os
import shutil
import sys
import tempfile

import pytest

BACKEND_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if BACKEND_DIR not in sys.path:
    sys.path.insert(0, BACKEND_DIR)

_TEST_DIR = tempfile.mkdtemp(prefix="foodbridge-tests-")
atexit.register(shutil.rmtree, _TEST_DIR, ignore_errors=True)

# Must be set before importing app modules: settings and the engine are created at import time.
os.environ["DATABASE_URL"] = f"sqlite:///{os.path.join(_TEST_DIR, 'test.db')}"
os.environ["SEED_DEMO_DATA"] = "false"
os.environ["ENVIRONMENT"] = "development"
os.environ["CLERK_SECRET_KEY"] = ""
os.environ["CLERK_JWT_KEY"] = ""

from fastapi.testclient import TestClient  # noqa: E402

import app.models  # noqa: F401,E402
from app.core import clerk as clerk_service  # noqa: E402
from app.core.clerk import ClerkProfileError, ClerkUserProfile, ClerkVerificationError  # noqa: E402
from app.core.security import UNUSED_PASSWORD_HASH  # noqa: E402
from app.db.session import Base, SessionLocal, engine  # noqa: E402
from app.main import app  # noqa: E402
from app.models import User, UserRole  # noqa: E402

TEST_EMAIL = "real.user@example.com"
ADMIN_EMAIL = "admin.real@example.com"


class FakeClerk:
    """In-memory stand-in for Clerk token verification and Backend API profile lookup."""

    def __init__(self):
        self.identities: dict[str, ClerkUserProfile] = {}
        self.tokens: dict[str, str] = {}
        self.fetch_calls: list[str] = []

    def add_identity(
        self,
        clerk_user_id: str,
        email: str,
        full_name: str = "Clerk User",
        *,
        verified: bool = True,
        phone: str | None = None,
    ) -> dict[str, str]:
        token = f"token_{clerk_user_id}"
        self.identities[clerk_user_id] = ClerkUserProfile(
            clerk_user_id=clerk_user_id,
            email=email.lower(),
            email_verified=verified,
            full_name=full_name,
            phone=phone,
        )
        self.tokens[token] = clerk_user_id
        return {"token": token, "clerk_user_id": clerk_user_id, "email": email.lower()}

    def verify(self, request) -> dict[str, str]:
        header = request.headers.get("Authorization", "")
        scheme, _, token = header.partition(" ")
        if scheme.lower() != "bearer" or not token:
            raise ClerkVerificationError("Authentication required")
        clerk_user_id = self.tokens.get(token.strip())
        if clerk_user_id is None:
            raise ClerkVerificationError("Invalid or expired session. Please sign in again.")
        return {"sub": clerk_user_id, "sid": f"session_{clerk_user_id}"}

    def fetch_profile(self, clerk_user_id: str) -> ClerkUserProfile:
        self.fetch_calls.append(clerk_user_id)
        profile = self.identities.get(clerk_user_id)
        if profile is None:
            raise ClerkProfileError("Could not load your Clerk profile. Please try again.")
        return profile


@pytest.fixture()
def clerk(monkeypatch):
    fake = FakeClerk()
    monkeypatch.setattr(clerk_service, "verify_clerk_request", fake.verify)
    monkeypatch.setattr(clerk_service, "fetch_clerk_user_profile", fake.fetch_profile)
    return fake


@pytest.fixture()
def client():
    Base.metadata.drop_all(bind=engine)
    Base.metadata.create_all(bind=engine)
    with TestClient(app) as test_client:
        yield test_client


@pytest.fixture()
def user(client, clerk):
    with SessionLocal() as db:
        account = User(
            email=TEST_EMAIL,
            password_hash=UNUSED_PASSWORD_HASH,
            full_name="Real User",
            role=UserRole.admin,
            is_active=True,
        )
        db.add(account)
        db.commit()
        db.refresh(account)
        account_id = account.id
    identity = clerk.add_identity("user_real", TEST_EMAIL, "Real User")
    return {"id": account_id, "email": TEST_EMAIL, **identity}


@pytest.fixture()
def admin(client, clerk):
    with SessionLocal() as db:
        account = User(
            email=ADMIN_EMAIL,
            password_hash=UNUSED_PASSWORD_HASH,
            full_name="Admin User",
            role=UserRole.admin,
            is_active=True,
        )
        db.add(account)
        db.commit()
        db.refresh(account)
        account_id = account.id
    identity = clerk.add_identity("user_admin", ADMIN_EMAIL, "Admin User")
    return {"id": account_id, "email": ADMIN_EMAIL, **identity}


def auth_header(token: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {token}"}
