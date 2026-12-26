"""User-controlled distribution: no silent auto-dispatch.

Approving a request must only reserve the listing unless the donor/admin
explicitly picks a volunteer (or explicitly opts in to auto-assignment).
Dispatch via /routing/plan likewise requires an explicit volunteer_id.
"""
from datetime import timedelta

from app.core.security import UNUSED_PASSWORD_HASH, utcnow
from app.db.session import SessionLocal
from app.models import (
    DonationRequest,
    FoodCategory,
    FoodListing,
    ListingStatus,
    Organization,
    OrganizationType,
    RequestStatus,
    User,
    UserRole,
    VerificationStatus,
    VolunteerProfile,
)
from tests.conftest import auth_header


def _seed(*, capacity=25.0, available=True):
    """Create donor/recipient orgs, a volunteer, a listing and a pending request."""
    now = utcnow()
    with SessionLocal() as db:
        donor_org = Organization(
            name="Donor Bakery", org_type=OrganizationType.business,
            contact_email="donor@example.com", address="Thamel, Kathmandu",
            area="Thamel", city="Kathmandu", latitude=27.7154, longitude=85.3123,
            verification_status=VerificationStatus.verified,
        )
        recipient_org = Organization(
            name="Recipient NGO", org_type=OrganizationType.ngo,
            contact_email="ngo@example.com", address="Patan, Lalitpur",
            area="Patan", city="Lalitpur", latitude=27.6684, longitude=85.3100,
            verification_status=VerificationStatus.verified,
        )
        db.add_all([donor_org, recipient_org])
        db.flush()
        volunteer = User(
            email="vol@example.com", password_hash=UNUSED_PASSWORD_HASH,
            full_name="Vol Unteer", role=UserRole.volunteer, is_active=True,
        )
        db.add(volunteer)
        db.flush()
        db.add(VolunteerProfile(
            user_id=volunteer.id, vehicle_type="motorbike",
            max_capacity_kg=capacity, service_areas=["Thamel"],
            is_available=available,
        ))
        listing = FoodListing(
            organization_id=donor_org.id, title="Surplus bread",
            category=FoodCategory.bakery, quantity_kg=10.0, servings=20,
            prepared_at=now - timedelta(hours=1),
            safe_deadline=now + timedelta(hours=6),
            pickup_address="Main street 1", pickup_area="Thamel",
            latitude=27.7154, longitude=85.3123, status=ListingStatus.available,
        )
        db.add(listing)
        db.flush()
        request = DonationRequest(
            listing_id=listing.id, recipient_organization_id=recipient_org.id,
            quantity_kg=10.0, status=RequestStatus.pending,
        )
        db.add(request)
        db.commit()
        return {
            "volunteer_id": volunteer.id,
            "listing_id": listing.id,
            "request_id": request.id,
        }


def test_approve_defaults_to_reserve_only(client, admin, clerk):
    seed = _seed()
    clerk.add_identity("user_admin", admin["email"], "Admin User")
    resp = client.post(
        f"/api/requests/{seed['request_id']}/approve",
        json={}, headers=auth_header(admin["token"]),
    )
    assert resp.status_code == 200, resp.text
    body = resp.json()
    assert body["listing"]["status"] == "reserved"
    assert body["assignment"] is None
    assert body["route"] is None


def test_approve_with_explicit_volunteer_assigns_that_volunteer(client, admin, clerk):
    seed = _seed()
    resp = client.post(
        f"/api/requests/{seed['request_id']}/approve",
        json={"volunteer_id": seed["volunteer_id"]},
        headers=auth_header(admin["token"]),
    )
    assert resp.status_code == 200, resp.text
    body = resp.json()
    assert body["listing"]["status"] == "assigned"
    assert body["assignment"]["volunteer_id"] == seed["volunteer_id"]
    assert body["route"] is not None


def test_approve_with_ineligible_volunteer_does_not_mutate(client, admin, clerk):
    seed = _seed(capacity=5.0)  # below the 10 kg listing
    resp = client.post(
        f"/api/requests/{seed['request_id']}/approve",
        json={"volunteer_id": seed["volunteer_id"]},
        headers=auth_header(admin["token"]),
    )
    assert resp.status_code == 422, resp.text
    with SessionLocal() as db:
        req = db.get(DonationRequest, seed["request_id"])
        listing = db.get(FoodListing, seed["listing_id"])
        assert req.status == RequestStatus.pending
        assert listing.status == ListingStatus.available


def test_dispatch_requires_explicit_volunteer(client, admin, clerk):
    seed = _seed()
    approve = client.post(
        f"/api/requests/{seed['request_id']}/approve",
        json={}, headers=auth_header(admin["token"]),
    )
    assert approve.status_code == 200, approve.text
    # No volunteer_id -> validation error, nothing dispatched.
    missing = client.post(
        "/api/routing/plan", json={"listing_id": seed["listing_id"]},
        headers=auth_header(admin["token"]),
    )
    assert missing.status_code == 422, missing.text
    # Explicit volunteer -> dispatch works on the reserved listing.
    ok = client.post(
        "/api/routing/plan",
        json={"listing_id": seed["listing_id"], "volunteer_id": seed["volunteer_id"]},
        headers=auth_header(admin["token"]),
    )
    assert ok.status_code == 201, ok.text
    assert ok.json()["route"]["volunteer_id"] == seed["volunteer_id"]
