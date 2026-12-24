from __future__ import annotations

from sqlalchemy.orm import Session

from app.core.security import utcnow
from app.models import (
    CollectionAssignment,
    DeliveryRecord,
    DonationRequest,
    FoodListing,
    ListingStatus,
    Organization,
    RoutePlan,
    User,
    UserRole,
    WasteProcessingRecord,
)
from app.schemas.auth import OrganizationBrief, OrganizationOut, UserOut, VolunteerProfileOut
from app.schemas.donation import (
    AssignmentOut,
    DeliveryRecordOut,
    RequestOut,
    RoutePlanOut,
    WasteProcessingOut,
)
from app.schemas.listing import ListingBrief, ListingOut
from app.services.geo import haversine_km


def org_brief(org: Organization) -> OrganizationBrief:
    return OrganizationBrief.model_validate(org)


def org_full(org: Organization) -> OrganizationOut:
    data = OrganizationOut.model_validate(org)
    if org.donor_profile:
        p = org.donor_profile
        data.donor_profile = {
            "business_type": p.business_type,
            "food_categories": p.food_categories or [],
            "operating_hours": p.operating_hours,
            "pickup_instructions": p.pickup_instructions,
        }
    if org.recipient_profile:
        p = org.recipient_profile
        data.recipient_profile = {
            "contact_person": p.contact_person,
            "accepted_categories": p.accepted_categories or [],
            "storage_capacity_kg": p.storage_capacity_kg,
            "has_refrigeration": p.has_refrigeration,
            "refrigeration_capacity_kg": p.refrigeration_capacity_kg,
            "operating_hours": p.operating_hours,
        }
    return data


def user_out(user: User) -> UserOut:
    data = UserOut.model_validate(user)
    return data


def listing_brief(listing: FoodListing) -> ListingBrief:
    data = ListingBrief.model_validate(listing)
    if listing.organization is not None:
        data.organization = org_brief(listing.organization)
    return data


def listing_out(listing: FoodListing, viewer: User | None = None, match=None) -> ListingOut:
    data = ListingOut.model_validate(listing)
    now = utcnow()
    hours = (listing.safe_deadline - now).total_seconds() / 3600.0
    data.hours_to_deadline = round(hours, 1)
    if listing.status in (
        ListingStatus.expired,
        ListingStatus.withdrawn,
        ListingStatus.redirected,
        ListingStatus.completed,
    ):
        data.urgency = "closed"
    elif hours <= 0:
        data.urgency = "closed"
    elif hours <= 3:
        data.urgency = "critical"
    elif hours <= 8:
        data.urgency = "urgent"
    else:
        data.urgency = "normal"

    if viewer is not None:
        # Recipient match scores need a DB session for capacity, so list/detail routes pass `match`.
        if match is not None:
            data.match_score = match["score"]
            data.match_reasons = (match.get("reasons") or []) + (match.get("blockers") or [])
            data.distance_km = match["distance_km"]
        elif viewer.role == UserRole.volunteer and viewer.volunteer_profile is not None:
            p = viewer.volunteer_profile
            data.distance_km = round(haversine_km(listing.latitude, listing.longitude, p.base_latitude, p.base_longitude), 2)
        elif viewer.organization is not None and viewer.role in (UserRole.donor, UserRole.recipient):
            data.distance_km = round(
                haversine_km(listing.latitude, listing.longitude, viewer.organization.latitude, viewer.organization.longitude), 2
            )
    return data


def request_out(req: DonationRequest) -> RequestOut:
    data = RequestOut.model_validate(req)
    data.listing = listing_brief(req.listing)
    data.recipient_organization = org_brief(req.recipient_organization)
    data.requester_name = req.requested_by.full_name if req.requested_by else None
    return data


def delivery_out(record: DeliveryRecord | None) -> DeliveryRecordOut | None:
    if record is None:
        return None
    return DeliveryRecordOut.model_validate(record)


def assignment_out(assignment: CollectionAssignment) -> AssignmentOut:
    data = AssignmentOut.model_validate(assignment)
    data.listing = listing_brief(assignment.listing)
    data.volunteer_name = assignment.volunteer.full_name if assignment.volunteer else None
    data.delivery_record = delivery_out(assignment.delivery_record)
    return data


def route_out(plan: RoutePlan) -> RoutePlanOut:
    data = RoutePlanOut.model_validate(plan)
    data.volunteer_name = plan.volunteer.full_name if plan.volunteer else None
    data.assignments = [assignment_out(a) for a in plan.assignments]
    return data


def processing_out(record: WasteProcessingRecord) -> WasteProcessingOut:
    data = WasteProcessingOut.model_validate(record)
    data.listing_title = record.listing.title if record.listing else None
    return data
