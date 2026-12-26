from app.db.session import SessionLocal
from app.models import Organization, User, UserRole
from app.schemas.auth import RegisterIn
from conftest import ADMIN_EMAIL, TEST_EMAIL, auth_header


VOLUNTEER_PAYLOAD = {
    "role": "volunteer",
    "full_name": "New Volunteer",
    "phone": "+9779800000099",
    "vehicle_type": "motorbike",
    "max_capacity_kg": 20,
    "service_areas": ["Kathmandu"],
    "base_latitude": 27.7172,
    "base_longitude": 85.3240,
}

DONOR_PAYLOAD = {
    "role": "donor",
    "full_name": "New Baker",
    "organization_name": "Fresh Loaf Bakery",
    "organization_description": "Neighbourhood bakery.",
    "business_type": "bakery",
    "address": "Thamel Marg, Kathmandu",
    "area": "Thamel",
    "city": "Kathmandu",
    "latitude": 27.7154,
    "longitude": 85.3123,
    "food_categories": ["bakery", "prepared"],
    "operating_hours": "7:00 AM - 8:00 PM",
}


def test_unconfigured_clerk_returns_service_unavailable(client):
    response = client.get("/api/auth/me", headers=auth_header("anything"))
    assert response.status_code == 503
    assert "not configured" in response.json()["detail"].lower()


def test_missing_or_invalid_bearer_token_is_rejected(client, clerk):
    clerk.add_identity("user_one", "one@example.com")
    missing = client.get("/api/auth/me")
    assert missing.status_code == 401
    assert missing.json()["detail"] == "Authentication required"
    assert missing.headers["WWW-Authenticate"] == "Bearer"

    invalid = client.get("/api/auth/me", headers=auth_header("not-a-real-token"))
    assert invalid.status_code == 401
    assert "invalid or expired session" in invalid.json()["detail"].lower()


def test_me_links_existing_local_profile_by_verified_clerk_email(client, user):
    response = client.get("/api/auth/me", headers=auth_header(user["token"]))
    assert response.status_code == 200, response.text
    body = response.json()
    assert body["email"] == TEST_EMAIL
    assert body["role"] == "admin"

    with SessionLocal() as db:
        account = db.query(User).filter(User.id == user["id"]).one()
        assert account.clerk_user_id == user["clerk_user_id"]


def test_me_rejects_unverified_and_deactivated_accounts(client, clerk):
    clerk.add_identity("user_unverified", "unverified@example.com", verified=False)
    unverified = client.get("/api/auth/me", headers=auth_header("token_user_unverified"))
    assert unverified.status_code == 403
    assert "verify your email" in unverified.json()["detail"].lower()

    with SessionLocal() as db:
        inactive = User(
            email="inactive@example.com",
            clerk_user_id="user_inactive",
            full_name="Inactive User",
            role=UserRole.volunteer,
            is_active=False,
        )
        db.add(inactive)
        db.commit()
    clerk.add_identity("user_inactive", "inactive@example.com")
    blocked = client.get("/api/auth/me", headers=auth_header("token_user_inactive"))
    assert blocked.status_code == 403
    assert "deactivated" in blocked.json()["detail"].lower()


def test_new_clerk_identity_needs_onboarding(client, clerk):
    clerk.add_identity("user_new", "new.person@example.com", "New Person")
    response = client.get("/api/auth/me", headers=auth_header("token_user_new"))
    assert response.status_code == 404
    assert response.json()["detail"] == "Complete your FoodBridge profile to continue."


def test_onboarding_creates_volunteer_profile_for_clerk_identity(client, clerk):
    identity = clerk.add_identity("user_vol", "vol.new@example.com", "Vol New", phone="+9779811111111")
    response = client.post("/api/auth/register", headers=auth_header(identity["token"]), json=VOLUNTEER_PAYLOAD)
    assert response.status_code == 201, response.text
    body = response.json()
    assert body["email"] == "vol.new@example.com"
    assert body["role"] == "volunteer"
    assert body["full_name"] == "New Volunteer"
    assert body["phone"] == "+9779800000099"
    assert body["volunteer_profile"]["vehicle_type"] == "motorbike"
    assert "access_token" not in body

    me = client.get("/api/auth/me", headers=auth_header(identity["token"]))
    assert me.status_code == 200
    assert me.json()["id"] == body["id"]

    with SessionLocal() as db:
        account = db.query(User).filter(User.id == body["id"]).one()
        assert account.clerk_user_id == "user_vol"
        assert account.organization_id is None

    duplicate = client.post("/api/auth/register", headers=auth_header(identity["token"]), json=VOLUNTEER_PAYLOAD)
    assert duplicate.status_code == 409


def test_onboarding_creates_pending_donor_organization(client, clerk, admin):
    identity = clerk.add_identity("user_donor", "baker@example.com", "Baker")
    response = client.post("/api/auth/register", headers=auth_header(identity["token"]), json=DONOR_PAYLOAD)
    assert response.status_code == 201, response.text
    body = response.json()
    assert body["role"] == "donor"
    assert body["organization"]["verification_status"] == "pending"
    assert "is_demo" not in body["organization"]

    with SessionLocal() as db:
        org = db.query(Organization).filter(Organization.name == "Fresh Loaf Bakery").one()
        assert org.contact_email == "baker@example.com"
        assert not hasattr(org, "is_demo")


def test_onboarding_rejects_unverified_email_and_admin_role(client, clerk):
    unverified = clerk.add_identity("user_unverified2", "notverified@example.com", verified=False)
    response = client.post("/api/auth/register", headers=auth_header(unverified["token"]), json=VOLUNTEER_PAYLOAD)
    assert response.status_code == 403
    assert "verify your email" in response.json()["detail"].lower()

    verified = clerk.add_identity("user_admin_try", "wannabe@example.com")
    payload = {**VOLUNTEER_PAYLOAD, "role": "admin"}
    forbidden = client.post("/api/auth/register", headers=auth_header(verified["token"]), json=payload)
    assert forbidden.status_code == 422


def test_onboarding_links_existing_unlinked_email_and_returns_conflict(client, user, clerk):
    identity = clerk.add_identity("user_other", TEST_EMAIL, "Other Clerk Identity")
    response = client.post("/api/auth/register", headers=auth_header(identity["token"]), json=VOLUNTEER_PAYLOAD)
    assert response.status_code == 409
    assert "profile already exists" in response.json()["detail"].lower()

    with SessionLocal() as db:
        account = db.query(User).filter(User.id == user["id"]).one()
        assert account.clerk_user_id == "user_other"


def test_deactivating_account_blocks_future_requests(client, admin, clerk):
    with SessionLocal() as db:
        target = User(
            email="volunteer.target@example.com",
            clerk_user_id="user_target",
            full_name="Target Volunteer",
            role=UserRole.volunteer,
            is_active=True,
        )
        db.add(target)
        db.commit()
        db.refresh(target)
        target_id = target.id
    target_identity = clerk.add_identity("user_target", "volunteer.target@example.com", "Target Volunteer")

    assert client.get("/api/auth/me", headers=auth_header(target_identity["token"])).status_code == 200

    response = client.patch(
        f"/api/admin/users/{target_id}/status",
        headers=auth_header(admin["token"]),
        json={"is_active": False},
    )
    assert response.status_code == 200, response.text

    blocked = client.get("/api/auth/me", headers=auth_header(target_identity["token"]))
    assert blocked.status_code == 403
    assert "deactivated" in blocked.json()["detail"].lower()

    reactivated = client.patch(
        f"/api/admin/users/{target_id}/status",
        headers=auth_header(admin["token"]),
        json={"is_active": True},
    )
    assert reactivated.status_code == 200
    assert client.get("/api/auth/me", headers=auth_header(target_identity["token"])).status_code == 200


def test_profile_updates_local_details_only(client, clerk):
    identity = clerk.add_identity("user_vol2", "vol2@example.com", "Vol Two")
    created = client.post("/api/auth/register", headers=auth_header(identity["token"]), json=VOLUNTEER_PAYLOAD)
    assert created.status_code == 201
    updated = client.put(
        "/api/profile",
        headers=auth_header(identity["token"]),
        json={"full_name": "Updated Name", "phone": "+9779800000123", "max_capacity_kg": 30},
    )
    assert updated.status_code == 200, updated.text
    body = updated.json()
    assert body["user"]["full_name"] == "Updated Name"
    assert body["user"]["phone"] == "+9779800000123"
    assert body["volunteer_profile"]["max_capacity_kg"] == 30


def test_removed_custom_auth_endpoints_are_gone(client, user):
    assert client.post("/api/auth/login", json={"email": TEST_EMAIL, "password": "x"}).status_code in (404, 405)
    assert client.post("/api/auth/logout", headers=auth_header(user["token"])).status_code in (404, 405)
    assert client.post(
        "/api/profile/password",
        headers=auth_header(user["token"]),
        json={"current_password": "x", "new_password": "y"},
    ).status_code in (404, 405)


def test_security_headers_and_health(client):
    health = client.get("/api/health")
    assert health.status_code == 200
    assert health.json()["clerk_configured"] is False
    assert health.headers["X-Content-Type-Options"] == "nosniff"
    assert health.headers["X-Frame-Options"] == "DENY"
    assert health.headers["Referrer-Policy"] == "no-referrer"


def test_register_schema_requires_role_specific_fields():
    import pytest
    from pydantic import ValidationError

    with pytest.raises(ValidationError):
        RegisterIn(role="donor", full_name="Missing Org")
    payload = RegisterIn(role="volunteer", full_name="Valid Vol", vehicle_type="bike", max_capacity_kg=10)
    assert payload.role == "volunteer"
