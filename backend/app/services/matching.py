from __future__ import annotations

from sqlalchemy import func
from sqlalchemy.orm import Session

from app.core.security import utcnow
from app.models import (
    CollectionAssignment,
    DonationMatch,
    DonationRequest,
    FoodListing,
    ListingStatus,
    Organization,
    RecipientProfile,
    RequestStatus,
    User,
    UserRole,
    VerificationStatus,
    VolunteerProfile,
)
from app.services.geo import estimate_minutes, estimate_road_km, haversine_km

CATEGORY_LABELS = {
    "bakery": "bakery products",
    "prepared": "prepared meals",
    "produce": "fresh produce",
    "dairy": "dairy products",
    "grains": "grains and staples",
    "packaged": "packaged goods",
    "other": "food items",
}


def committed_storage_kg(db: Session, recipient_org_id: int, exclude_listing_id: int | None = None) -> float:
    """Approved, in-progress donations reserve recipient storage until the donation is completed."""
    query = (
        db.query(func.coalesce(func.sum(DonationRequest.quantity_kg), 0.0))
        .join(FoodListing, FoodListing.id == DonationRequest.listing_id)
        .filter(
            DonationRequest.recipient_organization_id == recipient_org_id,
            DonationRequest.status == RequestStatus.approved,
            FoodListing.status.in_(
                [ListingStatus.reserved, ListingStatus.assigned, ListingStatus.collected, ListingStatus.delivered]
            ),
        )
    )
    if exclude_listing_id is not None:
        query = query.filter(FoodListing.id != exclude_listing_id)
    return float(query.scalar() or 0.0)


def available_capacity_kg(db: Session, profile: RecipientProfile, exclude_listing_id: int | None = None) -> float:
    return max(0.0, float(profile.storage_capacity_kg or 0) - committed_storage_kg(db, profile.organization_id, exclude_listing_id))


def score_recipient(db: Session, listing: FoodListing, org: Organization, now=None) -> dict:
    """Transparent, weighted matching model. Returns a score out of 100 with a factor breakdown."""
    now = now or utcnow()
    profile: RecipientProfile | None = org.recipient_profile
    if profile is None:
        return {
            "eligible": False,
            "score": 0.0,
            "breakdown": {},
            "reasons": ["Recipient profile is incomplete"],
            "explanation": f"{org.name} has not completed a recipient profile.",
            "distance_km": haversine_km(listing.latitude, listing.longitude, org.latitude, org.longitude),
        }

    distance = haversine_km(listing.latitude, listing.longitude, org.latitude, org.longitude)
    accepted = list(profile.accepted_categories or [])
    category_ok = listing.category.value in accepted or "all" in accepted
    category_score = 30.0 if category_ok else 0.0

    # Distance: full 25 inside 1 km, linearly declining to zero at 15 km.
    distance_score = 25.0 * max(0.0, 1.0 - distance / 15.0)

    capacity = available_capacity_kg(db, profile, exclude_listing_id=listing.id)
    if profile.storage_capacity_kg > 0:
        capacity_ratio = min(1.0, capacity / max(listing.quantity_kg, 0.01))
    else:
        capacity_ratio = 0.0
    capacity_score = 20.0 * capacity_ratio

    road_km = estimate_road_km(listing.latitude, listing.longitude, org.latitude, org.longitude)
    travel_min = estimate_minutes(road_km)
    arrival = now + __import__("datetime").timedelta(minutes=travel_min + 20)
    deadline_ok = arrival < listing.safe_deadline
    deadline_score = 15.0 if deadline_ok else 0.0

    cold_required = bool(listing.requires_refrigeration or listing.storage_type.value == "frozen")
    cold_ok = (not cold_required) or bool(profile.has_refrigeration)
    cold_capacity_ok = True
    if cold_required and listing.storage_type.value == "frozen" and profile.refrigeration_capacity_kg:
        cold_capacity_ok = profile.refrigeration_capacity_kg >= min(listing.quantity_kg, capacity)
    storage_score = 10.0 if cold_ok else 0.0

    eligible = bool(category_ok and capacity >= listing.quantity_kg and deadline_ok and cold_ok)
    score = round(category_score + distance_score + capacity_score + deadline_score + storage_score, 1)

    reasons: list[str] = []
    blockers: list[str] = []
    if category_ok:
        reasons.append(f"accepts {CATEGORY_LABELS.get(listing.category.value, listing.category.value)}")
    else:
        blockers.append(f"does not accept {CATEGORY_LABELS.get(listing.category.value, 'this category')}")
    if capacity >= listing.quantity_kg:
        reasons.append(f"has {capacity:.1f} kg of free storage for this {listing.quantity_kg:g} kg listing")
    elif capacity > 0:
        blockers.append(f"only has {capacity:.1f} kg of free storage (a partial request is possible)")
    else:
        blockers.append("has no free storage capacity")
    if distance <= 3:
        reasons.append(f"is nearby ({distance:.1f} km away)")
    elif distance <= 8:
        reasons.append(f"is {distance:.1f} km away")
    else:
        blockers.append(f"is relatively far ({distance:.1f} km away)")
    if deadline_ok:
        reasons.append(f"can reach the pickup with about {max(0, int((listing.safe_deadline - arrival).total_seconds() // 60))} min before the safe deadline")
    else:
        blockers.append("cannot reach the pickup before the safe collection deadline")
    if cold_required:
        if cold_ok:
            reasons.append("has cold storage for the required handling")
        else:
            blockers.append("lacks the refrigeration required for this listing")
    elif storage_score:
        reasons.append("can store this ambient listing")

    breakdown = {
        "category": round(category_score, 1),
        "distance": round(distance_score, 1),
        "capacity": round(capacity_score, 1),
        "deadline": round(deadline_score, 1),
        "storage": round(storage_score, 1),
        "max": {"category": 30, "distance": 25, "capacity": 20, "deadline": 15, "storage": 10},
        "available_capacity_kg": round(capacity, 1),
        "travel_estimate_min": round(travel_min, 1),
    }

    if eligible:
        explanation = f"{org.name} is recommended because it " + ", ".join(reasons[:-1]) + (", and " if len(reasons) > 1 else "") + reasons[-1] + "."
    elif blockers:
        explanation = f"{org.name} is not eligible for the full listing because it " + "; ".join(blockers) + "."
    else:
        explanation = f"{org.name} is not eligible for this listing."

    return {
        "eligible": eligible,
        "score": score,
        "breakdown": breakdown,
        "reasons": reasons,
        "blockers": blockers,
        "explanation": explanation,
        "distance_km": round(distance, 2),
        "available_capacity_kg": round(capacity, 1),
    }


def compute_matches(db: Session, listing: FoodListing, persist: bool = True) -> list[dict]:
    """Evaluate all verified recipient organizations and optionally persist ranked donation_matches rows."""
    orgs = (
        db.query(Organization)
        .join(RecipientProfile, RecipientProfile.organization_id == Organization.id)
        .filter(Organization.org_type == "ngo", Organization.verification_status == VerificationStatus.verified)
        .all()
    )
    now = utcnow()
    results = []
    for org in orgs:
        scored = score_recipient(db, listing, org, now=now)
        results.append(
            {
                "recipient_organization_id": org.id,
                "recipient_name": org.name,
                "recipient_area": org.area,
                "score": scored["score"],
                "breakdown": scored["breakdown"],
                "explanation": scored["explanation"],
                "distance_km": scored["distance_km"],
                "eligible": scored["eligible"],
                "accepted_categories": list(org.recipient_profile.accepted_categories or []),
                "storage_capacity_kg": org.recipient_profile.storage_capacity_kg,
                "has_refrigeration": org.recipient_profile.has_refrigeration,
            }
        )
    results.sort(key=lambda item: (not item["eligible"], -item["score"], item["distance_km"]))
    for index, item in enumerate(results, start=1):
        item["rank"] = index

    if persist:
        db.query(DonationMatch).filter(DonationMatch.listing_id == listing.id).delete(synchronize_session=False)
        for item in results:
            db.add(
                DonationMatch(
                    listing_id=listing.id,
                    recipient_organization_id=item["recipient_organization_id"],
                    score=item["score"],
                    rank=item["rank"],
                    breakdown=item["breakdown"],
                    explanation=item["explanation"],
                    distance_km=item["distance_km"],
                    eligible=item["eligible"],
                    generated_at=now,
                )
            )
        db.flush()
    return results


def recommend_volunteer(db: Session, listing: FoodListing) -> tuple[User | None, list[dict]]:
    """Rank available volunteers for a single pickup. Used by RouteRescue dispatch."""
    volunteers = (
        db.query(User)
        .join(VolunteerProfile, VolunteerProfile.user_id == User.id)
        .filter(User.role == UserRole.volunteer, User.is_active.is_(True), VolunteerProfile.is_available.is_(True))
        .all()
    )
    active_states = [ListingStatus.assigned]
    ranked: list[dict] = []
    for user in volunteers:
        profile = user.volunteer_profile
        active_count = (
            db.query(func.count(CollectionAssignment.id))
            .join(FoodListing, FoodListing.id == CollectionAssignment.listing_id)
            .filter(
                CollectionAssignment.volunteer_id == user.id,
                CollectionAssignment.status.in_(["assigned", "accepted"]),
                FoodListing.status.in_(active_states),
            )
            .scalar()
            or 0
        )
        distance = haversine_km(listing.latitude, listing.longitude, profile.base_latitude, profile.base_longitude)
        capacity_ok = profile.max_capacity_kg >= listing.quantity_kg
        load_ok = active_count < 4
        score = max(0.0, 60.0 - distance * 4.0) + max(0.0, 25.0 - active_count * 6.0) + (15.0 if capacity_ok else 0.0)
        ranked.append(
            {
                "volunteer_id": user.id,
                "name": user.full_name,
                "score": round(score, 1),
                "distance_to_pickup_km": round(distance, 2),
                "active_stops": int(active_count),
                "max_capacity_kg": profile.max_capacity_kg,
                "vehicle_type": profile.vehicle_type,
                "eligible": bool(capacity_ok and load_ok),
            }
        )
    ranked.sort(key=lambda item: (not item["eligible"], -item["score"]))
    chosen = next((item for item in ranked if item["eligible"]), None)
    if not chosen:
        return None, ranked
    user = db.get(User, chosen["volunteer_id"])
    return user, ranked
