"""Idempotent demo dataset for FoodBridge, based on fictional organizations in Kathmandu.

Every seeded record is explicitly flagged `is_demo=True`. The seed only runs when the users table is empty.
"""
from __future__ import annotations

import random
from datetime import datetime, time, timedelta

from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.security import hash_password, utcnow
from app.models import (
    AssignmentStatus,
    AuditLog,
    CollectionAssignment,
    DeliveryRecord,
    DonationRequest,
    DonorProfile,
    FoodCategory,
    FoodListing,
    ListingReport,
    ListingStatus,
    Notification,
    NotificationType,
    Organization,
    OrganizationType,
    RecipientProfile,
    ReportStatus,
    RequestStatus,
    RoutePlan,
    RoutePlanStatus,
    StorageType,
    SurplusHistory,
    User,
    UserRole,
    VerificationStatus,
    VolunteerProfile,
    WastePathway,
    WasteProcessingRecord,
)
from app.services.geo import AVERAGE_SPEED_KMH, ROAD_FACTOR, SERVICE_MINUTES_PER_STOP, haversine_km
from app.services.matching import compute_matches

DEMO_PASSWORD = "Demo@1234"


def _km(a, b) -> float:
    return haversine_km(a[0], a[1], b[0], b[1]) * ROAD_FACTOR


def _surplus_series(seed: int, base: float, days: int, trend: float = 0.0) -> list[float]:
    rng = random.Random(seed)
    weekday_factor = [0.94, 0.92, 0.95, 0.98, 1.06, 1.24, 1.18]  # Monday..Sunday; weekends busier
    values = []
    for i in range(days):
        date = (utcnow() - timedelta(days=days - i)).date()
        factor = weekday_factor[date.weekday()]
        drift = 1.0 + trend * (i / max(1, days - 1))
        noise = rng.uniform(-0.10, 0.10)
        values.append(round(max(0.5, base * factor * drift * (1 + noise)), 1))
    return values


def seed_demo_data(db: Session, force: bool = False) -> bool:
    if not force and db.query(User).first() is not None:
        return False

    now = utcnow()
    pwd = hash_password(DEMO_PASSWORD)

    def ago(days: float = 0, hours: float = 0, minutes: float = 0) -> datetime:
        return now - timedelta(days=days, hours=hours, minutes=minutes)

    def ahead(hours: float = 0, minutes: float = 0) -> datetime:
        return now + timedelta(hours=hours, minutes=minutes)

    # ------------------------------------------------------------------ Organizations
    org_specs = [
        dict(key="sunrise", name="Sunrise Bakery", org_type=OrganizationType.business, area="Thamel", address="Paknajol Marg, Thamel, Kathmandu", latitude=27.7154, longitude=85.3123, status=VerificationStatus.verified, description="Neighbourhood bakery and café baking fresh bread, pastries, and celebration cakes daily.", phone="01-5550101"),
        dict(key="himalayan", name="Himalayan Bowl Kitchen", org_type=OrganizationType.business, area="Lazimpat", address="Lazimpat Road, near Hotel Shanker, Kathmandu", latitude=27.7237, longitude=85.3227, status=VerificationStatus.verified, description="Family-run Nepali kitchen serving thali, momo, and seasonal bowls.", phone="01-5550102"),
        dict(key="newa", name="Newa Fresh Mart", org_type=OrganizationType.business, area="Patan", address="Mangal Bazaar, Patan, Lalitpur", latitude=27.6766, longitude=85.3180, status=VerificationStatus.verified, description="Community grocery specialising in local produce, dairy, and staples.", phone="01-5550103"),
        dict(key="koteshwor", name="Koteshwor Daily Store", org_type=OrganizationType.business, area="Koteshwor", address="Koteshwor Chowk, Kathmandu", latitude=27.6789, longitude=85.3490, status=VerificationStatus.verified, description="Corner grocery and fresh bakery counter serving the Koteshwor community.", phone="01-5550104"),
        dict(key="greenleaf", name="Green Leaf Café", org_type=OrganizationType.business, area="Baluwatar", address="Baluwatar Marg, Kathmandu", latitude=27.7270, longitude=85.3290, status=VerificationStatus.pending, description="New garden café awaiting verification.", phone="01-5550105"),
        dict(key="hope", name="Hope Kitchen Nepal", org_type=OrganizationType.ngo, area="New Baneshwor", address="New Baneshwor Chowk, Kathmandu", latitude=27.6915, longitude=85.3420, status=VerificationStatus.verified, description="Community kitchen serving daily meals to families and shelter residents in New Baneshwor.", phone="01-5550201"),
        dict(key="patanfb", name="Patan Food Bank", org_type=OrganizationType.ngo, area="Patan", address="Pulchowk Road, Patan, Lalitpur", latitude=27.6722, longitude=85.3250, status=VerificationStatus.verified, description="Volunteer-run food bank redistributing staples and produce across Patan.", phone="01-5550202"),
        dict(key="community", name="Community Kitchen Koteshwor", org_type=OrganizationType.ngo, area="Koteshwor", address="Koteshwor Height, Kathmandu", latitude=27.6800, longitude=85.3470, status=VerificationStatus.verified, description="Neighbourhood kitchen providing hot meals and food parcels in Koteshwor.", phone="01-5550203"),
        dict(key="shelter", name="Lazimpat Girls Shelter", org_type=OrganizationType.ngo, area="Lazimpat", address="Lazimpat, Kathmandu", latitude=27.7218, longitude=85.3210, status=VerificationStatus.pending, description="Residential shelter awaiting verification.", phone="01-5550204"),
    ]
    orgs: dict[str, Organization] = {}
    for spec in org_specs:
        org = Organization(
            name=spec["name"],
            org_type=spec["org_type"],
            description=spec["description"],
            contact_email=f"{spec['key']}@demo.foodbridge.local",
            contact_phone=spec["phone"],
            address=spec["address"],
            area=spec["area"],
            city="Kathmandu" if spec["area"] not in ("Patan",) else "Lalitpur",
            latitude=spec["latitude"],
            longitude=spec["longitude"],
            verification_status=spec["status"],
            verification_note="Seeded demo organization." if spec["status"] == VerificationStatus.verified else "Demo registration awaiting review.",
            is_demo=True,
        )
        db.add(org)
        orgs[spec["key"]] = org
    db.flush()

    db.add_all(
        [
            DonorProfile(organization_id=orgs["sunrise"].id, business_type="bakery", food_categories=["bakery"], operating_hours="7:00 AM – 8:00 PM", pickup_instructions="Ask for the surplus counter at the side entrance."),
            DonorProfile(organization_id=orgs["himalayan"].id, business_type="restaurant", food_categories=["prepared", "produce"], operating_hours="10:00 AM – 9:30 PM", pickup_instructions="Use the service lane; kitchen staff will hand over sealed trays."),
            DonorProfile(organization_id=orgs["newa"].id, business_type="grocery", food_categories=["produce", "dairy", "grains", "packaged"], operating_hours="7:00 AM – 8:30 PM", pickup_instructions="Collection from the rear loading bay on Mangal Bazaar."),
            DonorProfile(organization_id=orgs["koteshwor"].id, business_type="grocery", food_categories=["bakery", "produce", "packaged"], operating_hours="6:30 AM – 9:00 PM", pickup_instructions="Pickup at the bakery counter; bring your own crates."),
            DonorProfile(organization_id=orgs["greenleaf"].id, business_type="restaurant", food_categories=["prepared", "produce"], operating_hours="9:00 AM – 9:00 PM"),
            RecipientProfile(organization_id=orgs["hope"].id, contact_person="Sita Karki", accepted_categories=["bakery", "prepared", "produce", "dairy", "grains", "packaged"], storage_capacity_kg=120, has_refrigeration=True, refrigeration_capacity_kg=45, operating_hours="6:00 AM – 10:00 PM"),
            RecipientProfile(organization_id=orgs["patanfb"].id, contact_person="Deepak Shakya", accepted_categories=["bakery", "produce", "grains", "packaged"], storage_capacity_kg=160, has_refrigeration=False, refrigeration_capacity_kg=0, operating_hours="8:00 AM – 7:00 PM"),
            RecipientProfile(organization_id=orgs["community"].id, contact_person="Kamala Adhikari", accepted_categories=["bakery", "prepared", "produce", "dairy", "grains", "packaged", "other"], storage_capacity_kg=85, has_refrigeration=True, refrigeration_capacity_kg=25, operating_hours="7:00 AM – 9:00 PM"),
            RecipientProfile(organization_id=orgs["shelter"].id, contact_person="Rita Shrestha", accepted_categories=["bakery", "produce", "grains", "packaged"], storage_capacity_kg=40, has_refrigeration=False, refrigeration_capacity_kg=0, operating_hours="7:00 AM – 8:00 PM"),
        ]
    )

    # ------------------------------------------------------------------ Users
    user_specs = [
        dict(email="admin@demo.foodbridge", full_name="Alisha Adhikari", phone="9800000000", role=UserRole.admin, org=None, volunteer=None),
        dict(email="owner@demo.foodbridge", full_name="Aarav Shrestha", phone="9800000001", role=UserRole.donor, org="sunrise", volunteer=None),
        dict(email="restaurant@demo.foodbridge", full_name="Maya Gurung", phone="9800000002", role=UserRole.donor, org="himalayan", volunteer=None),
        dict(email="grocery@demo.foodbridge", full_name="Rajan Maharjan", phone="9800000003", role=UserRole.donor, org="newa", volunteer=None),
        dict(email="store@demo.foodbridge", full_name="Bikash Tamang", phone="9800000004", role=UserRole.donor, org="koteshwor", volunteer=None),
        dict(email="greenleaf@demo.foodbridge", full_name="Nima Sherpa", phone="9800000005", role=UserRole.donor, org="greenleaf", volunteer=None),
        dict(email="ngo@demo.foodbridge", full_name="Sita Karki", phone="9800000010", role=UserRole.recipient, org="hope", volunteer=None),
        dict(email="patan@demo.foodbridge", full_name="Deepak Shakya", phone="9800000011", role=UserRole.recipient, org="patanfb", volunteer=None),
        dict(email="community@demo.foodbridge", full_name="Kamala Adhikari", phone="9800000012", role=UserRole.recipient, org="community", volunteer=None),
        dict(email="shelter@demo.foodbridge", full_name="Rita Shrestha", phone="9800000013", role=UserRole.recipient, org="shelter", volunteer=None),
        dict(email="volunteer@demo.foodbridge", full_name="Nisha Rai", phone="9800000020", role=UserRole.volunteer, org=None, volunteer=dict(vehicle="motorbike", cap=30, base=(27.7120, 85.3180), areas=["New Baneshwor", "Thamel", "Patan", "Lazimpat", "Koteshwor"])),
        dict(email="volunteer2@demo.foodbridge", full_name="Prabin Lama", phone="9800000021", role=UserRole.volunteer, org=None, volunteer=dict(vehicle="scooter", cap=20, base=(27.6760, 85.3200), areas=["Patan", "Koteshwor", "New Baneshwor"])),
        dict(email="volunteer3@demo.foodbridge", full_name="Anita Thapa", phone="9800000022", role=UserRole.volunteer, org=None, volunteer=dict(vehicle="bicycle", cap=12, base=(27.7240, 85.3230), areas=["Lazimpat", "Thamel"])),
    ]
    users: dict[str, User] = {}
    for spec in user_specs:
        user = User(
            email=spec["email"],
            password_hash=pwd,
            full_name=spec["full_name"],
            phone=spec["phone"],
            role=spec["role"],
            organization_id=orgs[spec["org"]].id if spec["org"] else None,
            is_active=True,
            created_at=ago(days=60),
        )
        db.add(user)
        db.flush()
        users[spec["email"]] = user
        if spec["volunteer"]:
            v = spec["volunteer"]
            db.add(
                VolunteerProfile(
                    user_id=user.id,
                    vehicle_type=v["vehicle"],
                    max_capacity_kg=v["cap"],
                    service_areas=v["areas"],
                    base_latitude=v["base"][0],
                    base_longitude=v["base"][1],
                    is_available=True,
                )
            )
    db.flush()

    # ------------------------------------------------------------------ Historical unsold inventory (WasteWise)
    history_profiles = [
        ("sunrise", "bakery", 26.0, 0.04),
        ("himalayan", "prepared", 15.0, 0.02),
        ("himalayan", "produce", 6.0, 0.0),
        ("newa", "produce", 21.0, 0.05),
        ("newa", "dairy", 6.0, 0.0),
        ("newa", "grains", 8.0, -0.02),
        ("newa", "packaged", 10.0, 0.02),
        ("koteshwor", "bakery", 9.0, 0.0),
        ("koteshwor", "produce", 13.0, 0.03),
        ("koteshwor", "packaged", 7.0, 0.0),
    ]
    for idx, (org_key, category, base, trend) in enumerate(history_profiles):
        series = _surplus_series(1000 + idx * 37, base, 84, trend)
        for offset, value in enumerate(series):
            recorded = datetime.combine((now - timedelta(days=84 - offset)).date(), time(0, 0))
            db.add(SurplusHistory(organization_id=orgs[org_key].id, category=category, recorded_date=recorded, unsold_kg=value, source="demo_seed", created_at=recorded + timedelta(hours=22)))
    db.flush()

    # ------------------------------------------------------------------ Helpers for listings & workflow
    listing_seq = {"n": 0}

    def new_listing(
        org_key: str,
        title: str,
        category: str,
        qty: float,
        storage: str = "ambient",
        *,
        status: ListingStatus = ListingStatus.available,
        created_at: datetime | None = None,
        prepared_at: datetime | None = None,
        deadline: datetime | None = None,
        description: str | None = None,
        hours_ago: float = 1,
        deadline_hours: float = 5,
        allergens: str | None = None,
        servings: int | None = None,
        package_condition: str = "sealed",
        handling_notes: str | None = None,
        closed_at: datetime | None = None,
        completed_at: datetime | None = None,
        pickup_area: str | None = None,
    ) -> FoodListing:
        listing_seq["n"] += 1
        org = orgs[org_key]
        created = created_at or ago(hours=hours_ago)
        prepared = prepared_at or (created - timedelta(hours=2))
        deadline_at = deadline or ahead(hours=deadline_hours)
        owner = next(u for u in users.values() if u.organization_id == org.id)
        listing = FoodListing(
            organization_id=org.id,
            created_by_id=owner.id,
            title=title,
            description=description or f"Surplus from {org.name}, shared with the FoodBridge community.",
            category=FoodCategory(category),
            quantity_kg=qty,
            servings=servings if servings is not None else int(qty * 2),
            allergens=allergens,
            storage_type=StorageType(storage),
            requires_refrigeration=storage in ("refrigerated", "frozen"),
            package_condition=package_condition,
            handling_notes=handling_notes or ("Keep refrigerated until handover." if storage == "refrigerated" else "Store in a cool, dry place."),
            prepared_at=prepared,
            safe_deadline=deadline_at,
            pickup_address=org.address,
            pickup_area=pickup_area or org.area,
            pickup_instructions="Ask for the surplus food contact at the main counter.",
            latitude=org.latitude,
            longitude=org.longitude,
            status=status,
            is_demo=True,
            created_at=created,
            updated_at=completed_at or closed_at or created,
            closed_at=closed_at,
            completed_at=completed_at,
        )
        db.add(listing)
        db.flush()
        return listing

    def add_request(listing: FoodListing, recipient_key: str, status: RequestStatus, *, qty: float | None = None, created_at: datetime | None = None, approved_at: datetime | None = None, completed_at: datetime | None = None, message: str | None = None) -> DonationRequest:
        recipient_org = orgs[recipient_key]
        requester = next(u for u in users.values() if u.organization_id == recipient_org.id)
        req = DonationRequest(
            listing_id=listing.id,
            recipient_organization_id=recipient_org.id,
            requested_by_id=requester.id,
            quantity_kg=qty if qty is not None else listing.quantity_kg,
            message=message or "We can collect and distribute this to families in our meal programme.",
            status=status,
            created_at=created_at or listing.created_at + timedelta(minutes=20),
            approved_at=approved_at,
            completed_at=completed_at,
        )
        db.add(req)
        db.flush()
        return req

    def make_plan(assignments: list[CollectionAssignment], volunteer: User, status: RoutePlanStatus, created_at: datetime, updated_at: datetime) -> RoutePlan:
        base = (volunteer.volunteer_profile.base_latitude, volunteer.volunteer_profile.base_longitude)
        stops = []
        coords = [base]
        total_km = 0.0
        prev = base
        order_no = 1
        for assignment in assignments:
            listing = assignment.listing
            req = next(r for r in listing.requests if r.status in (RequestStatus.approved, RequestStatus.completed))
            dest = orgs_by_id[req.recipient_organization_id]
            total_km += _km(prev, (listing.latitude, listing.longitude))
            stops.append(
                {
                    "order": order_no,
                    "kind": "pickup",
                    "assignment_id": assignment.id,
                    "listing_id": listing.id,
                    "label": f"Pick up · {listing.title}",
                    "organization": listing.organization.name,
                    "address": listing.pickup_address,
                    "area": listing.pickup_area,
                    "latitude": listing.latitude,
                    "longitude": listing.longitude,
                    "deadline": listing.safe_deadline.isoformat() + "Z",
                    "quantity_kg": listing.quantity_kg,
                    "category": listing.category.value,
                    "urgent": listing.safe_deadline <= updated_at + timedelta(hours=4),
                }
            )
            coords.append((listing.latitude, listing.longitude))
            order_no += 1
            total_km += _km((listing.latitude, listing.longitude), (dest.latitude, dest.longitude))
            stops.append(
                {
                    "order": order_no,
                    "kind": "dropoff",
                    "assignment_id": assignment.id,
                    "listing_id": listing.id,
                    "label": f"Deliver to · {dest.name}",
                    "organization": dest.name,
                    "address": dest.address,
                    "area": dest.area,
                    "latitude": dest.latitude,
                    "longitude": dest.longitude,
                    "deadline": None,
                    "quantity_kg": listing.quantity_kg,
                    "category": listing.category.value,
                    "urgent": False,
                }
            )
            coords.append((dest.latitude, dest.longitude))
            prev = (dest.latitude, dest.longitude)
            order_no += 1
        total_km = round(total_km, 2)
        duration = round(total_km / AVERAGE_SPEED_KMH * 60 + len(stops) * SERVICE_MINUTES_PER_STOP, 1)
        plan = RoutePlan(
            volunteer_id=volunteer.id,
            status=status,
            stops=stops,
            geometry=[[round(lat, 6), round(lng, 6)] for lat, lng in coords],
            distance_km=total_km,
            duration_min=duration,
            source="fallback",
            urgent=any(s["urgent"] for s in stops),
            notes="Seeded single-vehicle route. Distances estimated from great-circle distance × 1.35 road factor at 18 km/h; live traffic is not used.",
            created_at=created_at,
            updated_at=updated_at,
        )
        db.add(plan)
        db.flush()
        for assignment in assignments:
            assignment.route_plan_id = plan.id
            assignment.distance_km = round(total_km / len(assignments), 2)
        return plan

    orgs_by_id = {org.id: org for org in orgs.values()}

    # ------------------------------------------------------------------ Completed donation history (analytics)
    completed_specs = [
        # (days_ago, org, title, category, qty, storage, recipient, volunteer_email)
        (1, "sunrise", "Morning bread & bun boxes", "bakery", 24.0, "ambient", "hope", "volunteer@demo.foodbridge"),
        (2, "newa", "Seasonal vegetable crates", "produce", 18.0, "ambient", "patanfb", "volunteer2@demo.foodbridge"),
        (2, "himalayan", "Dal bhat meal trays", "prepared", 12.0, "refrigerated", "hope", "volunteer@demo.foodbridge"),
        (3, "koteshwor", "Bakery counter surplus", "bakery", 9.0, "ambient", "community", "volunteer2@demo.foodbridge"),
        (4, "sunrise", "Whole wheat loaves", "bakery", 16.0, "ambient", "hope", "volunteer@demo.foodbridge"),
        (5, "newa", "Dairy surplus: paneer & curd", "dairy", 8.0, "refrigerated", "hope", "volunteer@demo.foodbridge"),
        (6, "himalayan", "Vegetable momo trays", "prepared", 10.0, "refrigerated", "community", "volunteer2@demo.foodbridge"),
        (7, "koteshwor", "Rice & lentil family packs", "packaged", 15.0, "ambient", "community", "volunteer2@demo.foodbridge"),
        (8, "sunrise", "Pastry selection boxes", "bakery", 30.0, "ambient", "patanfb", "volunteer@demo.foodbridge"),
        (10, "newa", "Apples & leafy greens", "produce", 14.0, "ambient", "patanfb", "volunteer2@demo.foodbridge"),
        (11, "himalayan", "Fresh salad bowls", "prepared", 6.0, "refrigerated", "hope", "volunteer3@demo.foodbridge"),
        (13, "koteshwor", "Root vegetable mix", "produce", 16.0, "ambient", "community", "volunteer2@demo.foodbridge"),
        (15, "sunrise", "Seeded loaf & rolls", "bakery", 20.0, "ambient", "hope", "volunteer@demo.foodbridge"),
        (18, "newa", "Rice, flour & lentil staples", "grains", 22.0, "ambient", "patanfb", "volunteer2@demo.foodbridge"),
        (21, "koteshwor", "Packaged snack surplus", "packaged", 12.0, "ambient", "community", "volunteer2@demo.foodbridge"),
        (25, "himalayan", "Sel roti & aloo tarkari trays", "prepared", 9.0, "refrigerated", "hope", "volunteer@demo.foodbridge"),
        (28, "sunrise", "Celebration cake portions", "bakery", 14.0, "refrigerated", "hope", "volunteer@demo.foodbridge"),
        (32, "newa", "Organic vegetable baskets", "produce", 19.0, "ambient", "patanfb", "volunteer2@demo.foodbridge"),
        (38, "koteshwor", "Fresh bread & eggs", "bakery", 11.0, "ambient", "community", "volunteer2@demo.foodbridge"),
        (45, "sunrise", "Café sandwich loaves", "bakery", 18.0, "ambient", "hope", "volunteer@demo.foodbridge"),
    ]
    for days_ago, org_key, title, category, qty, storage, recipient_key, vol_email in completed_specs:
        start = ago(days=days_ago, hours=2)
        prepared = start - timedelta(hours=2)
        deadline = start + timedelta(hours=11)
        picked = start + timedelta(hours=1, minutes=30)
        delivered = start + timedelta(hours=2, minutes=40)
        received = start + timedelta(hours=2, minutes=55)
        listing = new_listing(
            org_key, title, category, qty, storage,
            status=ListingStatus.completed, created_at=start, prepared_at=prepared, deadline=deadline,
            closed_at=received, completed_at=received, servings=int(qty * 2),
        )
        req = add_request(listing, recipient_key, RequestStatus.completed, created_at=start + timedelta(minutes=15), approved_at=start + timedelta(minutes=28), completed_at=received)
        volunteer = users[vol_email]
        assignment = CollectionAssignment(
            listing_id=listing.id, volunteer_id=volunteer.id, status=AssignmentStatus.completed,
            assigned_at=start + timedelta(minutes=30), accepted_at=start + timedelta(minutes=40),
            picked_up_at=picked, delivered_at=delivered, completed_at=received,
        )
        db.add(assignment)
        db.flush()
        make_plan([assignment], volunteer, RoutePlanStatus.completed, start + timedelta(minutes=30), received)
        db.add(
            DeliveryRecord(
                assignment_id=assignment.id, picked_up_at=picked, delivered_at=delivered, received_at=received,
                received_by_name=orgs[recipient_key].recipient_profile.contact_person, quantity_kg=qty,
                pickup_condition_note="Packaging intact; checked at pickup.", delivery_note="Handed to kitchen receiving staff.", receipt_note="Accepted and counted into meal programme.",
                created_at=picked, updated_at=received,
            )
        )
        listing.updated_at = received
        req.quantity_kg = qty
    db.flush()

    # ------------------------------------------------------------------ Expired & redirected history
    expired_specs = [
        (2, "sunrise", "Day-old bread bundle", "bakery", 14.0, "ambient"),
        (4, "koteshwor", "Assorted vegetables", "produce", 9.0, "ambient"),
        (6, "himalayan", "Vegetable curry trays", "prepared", 5.0, "refrigerated"),
    ]
    for days_ago, org_key, title, category, qty, storage in expired_specs:
        start = ago(days=days_ago, hours=5)
        closed = start + timedelta(hours=9)
        listing = new_listing(org_key, title, category, qty, storage, status=ListingStatus.expired, created_at=start, prepared_at=start - timedelta(hours=1), deadline=closed, closed_at=closed)
        # One expired request explains why the listing did not reach a recipient.
        add_request(listing, "hope" if org_key != "koteshwor" else "community", RequestStatus.expired, created_at=start + timedelta(minutes=25))

    redirected_specs = [
        (3, "sunrise", "Burnt batch: puff pastries", "bakery", 6.0, WastePathway.compost, "not_suitable_for_human", "Trays were left in the oven too long; taste and appearance unacceptable for donation."),
        (6, "newa", "Overripe produce trimmings", "produce", 7.0, WastePathway.compost, "not_suitable_for_human", "Soft and bruised produce sorted out during quality checks."),
        (9, "koteshwor", "Damaged packaged snacks", "packaged", 4.0, WastePathway.landfill, "not_suitable_for_human", "Outer packaging torn and contents exposed; not suitable for human donation."),
    ]
    for days_ago, org_key, title, category, qty, pathway, decision, note in redirected_specs:
        recorded = ago(days=days_ago, hours=4)
        listing = new_listing(org_key, title, category, qty, "ambient", status=ListingStatus.redirected, created_at=recorded - timedelta(hours=2), prepared_at=recorded - timedelta(hours=4), deadline=recorded + timedelta(hours=5), closed_at=recorded, package_condition="damaged" if category == "packaged" else "sealed")
        db.add(
            WasteProcessingRecord(
                listing_id=listing.id,
                pathway=pathway,
                quantity_kg=qty,
                status="processed" if days_ago >= 6 else "received",
                recommendation_snapshot={
                    "decision": decision,
                    "decision_label": "Not suitable for human consumption",
                    "recommended_pathway": pathway.value,
                    "reasons": [note],
                    "disclaimer": "FoodCycle is decision support, not a food-safety certification.",
                },
                notes=note,
                recorded_by_id=next(u.id for u in users.values() if u.organization_id == listing.organization_id),
                recorded_at=recorded,
                processed_at=recorded + timedelta(days=1) if days_ago >= 6 else None,
            )
        )

    # ------------------------------------------------------------------ Active marketplace listings
    active_specs = [
        dict(org="sunrise", title="Surplus bread & pastry boxes", category="bakery", qty=30.0, storage="ambient", hours_ago=1, deadline_hours=6.5, allergens="Gluten, dairy, eggs", description="30 mixed boxes of today's bread, croissants, and pastries. Baked this morning; sealed and boxed for collection."),
        dict(org="sunrise", title="Croissants & danish tray", category="bakery", qty=8.0, storage="ambient", hours_ago=2.5, deadline_hours=3.0, allergens="Gluten, dairy", description="Butter croissants and fruit danishes from the morning bake. Best collected quickly."),
        dict(org="sunrise", title="Cinnamon rolls & brownies", category="bakery", qty=9.0, storage="ambient", hours_ago=2, deadline_hours=9.0, allergens="Gluten, dairy, nuts", description="Reserved for Community Kitchen Koteshwor — awaiting volunteer dispatch.", reserved=True, recipient="community"),
        dict(org="himalayan", title="Vegetable momo & dal trays", category="prepared", qty=15.0, storage="refrigerated", hours_ago=1.5, deadline_hours=5.0, allergens="Gluten (momo wrappers)", description="Steamed vegetable momo and dal in sealed catering trays, refrigerated immediately after lunch service."),
        dict(org="himalayan", title="Fresh salad bowls", category="prepared", qty=6.0, storage="refrigerated", hours_ago=3.0, deadline_hours=2.5, allergens="Sesame", description="Six sealed salad bowls with chickpeas and greens. Keep refrigerated."),
        dict(org="newa", title="Seasonal vegetable crates", category="produce", qty=22.0, storage="ambient", hours_ago=2.5, deadline_hours=9.0, description="Cauliflower, cabbage, carrots, and beans sorted from today's market stock."),
        dict(org="newa", title="Organic apples & greens", category="produce", qty=14.0, storage="refrigerated", hours_ago=3.0, deadline_hours=14.0, description="Apples, spinach, and coriander kept in the cold room. Slight cosmetic blemishes only."),
        dict(org="newa", title="Dairy surplus: paneer & curd", category="dairy", qty=9.0, storage="refrigerated", hours_ago=2.0, deadline_hours=7.0, allergens="Milk", description="Chilled paneer blocks and curd cups nearing the end of their retail display window."),
        dict(org="koteshwor", title="Packaged rice & lentil packs", category="packaged", qty=18.0, storage="ambient", hours_ago=4.0, deadline_hours=26.0, allergens="May contain traces of nuts", description="Sealed 1 kg rice and lentil packs with minor shelf-edge scuffing. Best-before dates are months away."),
        dict(org="koteshwor", title="Fresh bakery surplus", category="bakery", qty=9.0, storage="ambient", hours_ago=2.0, deadline_hours=8.0, allergens="Gluten, dairy", description="Buns, rolls, and sweet breads from the in-store bakery counter."),
        dict(org="koteshwor", title="Assorted root vegetables", category="produce", qty=16.0, storage="ambient", hours_ago=3.0, deadline_hours=18.0, description="Potatoes, sweet potatoes, and onions in mesh sacks."),
    ]
    avatar_by_org = {}
    for spec in active_specs:
        listing = new_listing(
            spec["org"], spec["title"], spec["category"], spec["qty"], spec["storage"],
            status=ListingStatus.reserved if spec.get("reserved") else ListingStatus.available,
            hours_ago=spec["hours_ago"], deadline_hours=spec["deadline_hours"],
            allergens=spec.get("allergens"), description=spec.get("description"),
            handling_notes="Inspect packaging and temperature at handover. Refrigerate immediately if chilled." if spec["storage"] == "refrigerated" else "Keep dry and sealed until handover.",
        )
        avatar_by_org[spec["title"]] = listing
        if spec.get("reserved"):
            add_request(listing, spec["recipient"], RequestStatus.approved, created_at=ago(hours=1.5), approved_at=ago(hours=1.2))
    db.flush()

    # Incoming request from Patan Food Bank on the flagship bakery listing (Hope Kitchen can still request).
    flagship = avatar_by_org["Surplus bread & pastry boxes"]
    add_request(flagship, "patanfb", RequestStatus.pending, qty=15.0, created_at=ago(minutes=35), message="We can collect 15 kg this afternoon for our Patan weekly parcel distribution.")
    add_request(avatar_by_org["Seasonal vegetable crates"], "patanfb", RequestStatus.pending, qty=22.0, created_at=ago(minutes=22), message="Our volunteers can collect the full crates before 6 PM.")
    add_request(avatar_by_org["Vegetable momo & dal trays"], "community", RequestStatus.pending, qty=8.0, created_at=ago(minutes=18), message="We can use 8 kg for tonight's community dinner.")
    add_request(avatar_by_org["Packaged rice & lentil packs"], "community", RequestStatus.pending, qty=10.0, created_at=ago(minutes=14), message="Requesting 10 kg for our weekend food parcels.")

    # Open moderation report on one listing
    reporter = users["patan@demo.foodbridge"]
    db.add(
        ListingReport(
            listing_id=avatar_by_org["Fresh bakery surplus"].id,
            reporter_user_id=reporter.id,
            reason="Packaging concern",
            details="The outer bakery bags looked torn during my visit. Please verify before another recipient collects.",
            status=ReportStatus.open,
            created_at=ago(hours=1, minutes=5),
        )
    )

    # ------------------------------------------------------------------ Assigned & delivered active workflow
    volunteer_nisha = users["volunteer@demo.foodbridge"]
    volunteer_prabin = users["volunteer2@demo.foodbridge"]

    bread = new_listing("sunrise", "Whole wheat bread crates", "bakery", 12.0, "ambient", status=ListingStatus.assigned, hours_ago=2.2, deadline_hours=5.0, allergens="Gluten", description="Twelve kilograms of whole wheat loaves packed in crates for Hope Kitchen's evening meals.")
    bread_req = add_request(bread, "hope", RequestStatus.approved, created_at=ago(hours=2), approved_at=ago(hours=1, minutes=40))
    a1 = CollectionAssignment(listing_id=bread.id, volunteer_id=volunteer_nisha.id, status=AssignmentStatus.assigned, assigned_at=ago(hours=1, minutes=30))
    db.add(a1)
    db.flush()

    veggies = new_listing("newa", "Mixed vegetable baskets", "produce", 11.0, "ambient", status=ListingStatus.assigned, hours_ago=2.8, deadline_hours=9.0, description="Mixed seasonal vegetables in reusable baskets for Hope Kitchen.")
    veggies_req = add_request(veggies, "hope", RequestStatus.approved, created_at=ago(hours=2.4), approved_at=ago(hours=2, minutes=10))
    a2 = CollectionAssignment(listing_id=veggies.id, volunteer_id=volunteer_nisha.id, status=AssignmentStatus.assigned, assigned_at=ago(hours=1, minutes=45))
    db.add(a2)
    db.flush()
    # Deadline-aware sequence: the bread pickup is due sooner than the vegetable pickup.
    make_plan([a1, a2], volunteer_nisha, RoutePlanStatus.active, ago(hours=1, minutes=20), ago(hours=1, minutes=20))

    delivered_listing = new_listing("sunrise", "Seeded loaf & rolls", "bakery", 10.0, "ambient", status=ListingStatus.delivered, hours_ago=3.0, deadline_hours=7.0, allergens="Gluten, sesame", description="Seeded loaves and dinner rolls delivered to Hope Kitchen; awaiting receipt confirmation.")
    delivered_req = add_request(delivered_listing, "hope", RequestStatus.approved, created_at=ago(hours=2.8), approved_at=ago(hours=2, minutes=35))
    a3 = CollectionAssignment(
        listing_id=delivered_listing.id, volunteer_id=volunteer_prabin.id, status=AssignmentStatus.delivered,
        assigned_at=ago(hours=2, minutes=25), accepted_at=ago(hours=2, minutes=15),
        picked_up_at=ago(hours=1, minutes=40), delivered_at=ago(minutes=35),
    )
    db.add(a3)
    db.flush()
    make_plan([a3], volunteer_prabin, RoutePlanStatus.active, ago(hours=2, minutes=25), ago(minutes=35))
    db.add(
        DeliveryRecord(
            assignment_id=a3.id, picked_up_at=a3.picked_up_at, delivered_at=a3.delivered_at,
            quantity_kg=delivered_listing.quantity_kg, pickup_condition_note="Sealed bags, still warm; checked with bakery staff.",
            delivery_note="Handed to Hope Kitchen receiving desk.", created_at=a3.picked_up_at, updated_at=a3.delivered_at,
        )
    )
    db.flush()

    # Persisted matching results for every currently available listing.
    for listing in db.query(FoodListing).filter(FoodListing.status == ListingStatus.available).all():
        compute_matches(db, listing, persist=True)

    # ------------------------------------------------------------------ Notifications & audit trail
    def note(email: str, ntype: NotificationType, title: str, message: str, link: str | None, minutes_ago: int, read: bool = False):
        db.add(
            Notification(
                user_id=users[email].id, type=ntype, title=title, message=message, link=link,
                is_read=read, created_at=ago(minutes=minutes_ago),
            )
        )

    note("owner@demo.foodbridge", NotificationType.request, "New donation request", "Patan Food Bank requested 15 kg of 'Surplus bread & pastry boxes'.", f"/listings/{flagship.id}", 34)
    note("owner@demo.foodbridge", NotificationType.assignment, "Volunteer assigned", "Nisha Rai will collect 'Whole wheat bread crates' and deliver it to Hope Kitchen Nepal.", "/routes", 88)
    note("owner@demo.foodbridge", NotificationType.completed, "Delivery confirmed — thank you", "Hope Kitchen Nepal confirmed receipt of 24 kg from 'Morning bread & bun boxes'.", "/analytics", 60 * 23, read=True)
    note("ngo@demo.foodbridge", NotificationType.delivery, "Delivery awaiting your confirmation", "Prabin Lama marked 'Seeded loaf & rolls' (10 kg) as delivered. Inspect it and confirm receipt.", "/requests", 34)
    note("ngo@demo.foodbridge", NotificationType.assignment, "Volunteer accepted pickup", "Nisha Rai accepted 'Whole wheat bread crates' and will collect it shortly.", f"/listings/{bread.id}", 60 * 24, read=True)
    note("volunteer@demo.foodbridge", NotificationType.assignment, "New collection assignment", "Collect 'Whole wheat bread crates' from Sunrise Bakery before its safe collection deadline.", "/routes", 89)
    note("volunteer@demo.foodbridge", NotificationType.system, "Route planned", "RouteRescue combined 2 nearby pickups into one run for you.", "/routes", 88, read=True)
    note("admin@demo.foodbridge", NotificationType.moderation, "New organization awaiting verification", "Green Leaf Café registered as business. Review its details in the verification queue.", "/admin?tab=verification", 60 * 20)
    note("admin@demo.foodbridge", NotificationType.moderation, "New listing report", "Deepak Shakya reported 'Fresh bakery surplus' for: Packaging concern.", "/admin?tab=reports", 64)

    db.add_all(
        [
            AuditLog(actor_user_id=users["owner@demo.foodbridge"].id, action="listing.created", entity_type="food_listing", entity_id=flagship.id, details={"title": flagship.title, "demo_seed": True}, created_at=ago(hours=1)),
            AuditLog(actor_user_id=users["patan@demo.foodbridge"].id, action="request.created", entity_type="donation_request", entity_id=None, details={"listing_id": flagship.id, "quantity_kg": 15.0, "demo_seed": True}, created_at=ago(minutes=35)),
            AuditLog(actor_user_id=users["ngo@demo.foodbridge"].id, action="request.approved", entity_type="donation_request", entity_id=None, details={"listing_id": bread.id, "auto_assign": True, "demo_seed": True}, created_at=ago(hours=1, minutes=40)),
            AuditLog(actor_user_id=users["patan@demo.foodbridge"].id, action="listing.reported", entity_type="food_listing", entity_id=avatar_by_org["Fresh bakery surplus"].id, details={"reason": "Packaging concern", "demo_seed": True}, created_at=ago(hours=1, minutes=5)),
            AuditLog(actor_user_id=None, action="seed.demo_data_loaded", entity_type="system", entity_id=None, details={"organizations": len(org_specs), "users": len(user_specs), "completed_donations": len(completed_specs)}, created_at=now),
        ]
    )

    db.commit()
    return True


if __name__ == "__main__":  # pragma: no cover
    from app.db.session import Base, SessionLocal, engine
    import app.models  # noqa: F401

    Base.metadata.create_all(bind=engine)
    with SessionLocal() as session:
        created = seed_demo_data(session)
        print("Demo data seeded." if created else "Database already contains users; seed skipped.")
