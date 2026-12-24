from __future__ import annotations

from datetime import timedelta

from sqlalchemy.orm import Session

from app.core.security import utcnow
from app.models import (
    AssignmentStatus,
    CollectionAssignment,
    DonationRequest,
    FoodListing,
    ListingStatus,
    NotificationType,
    RequestStatus,
)
from app.services.audit import log_audit, notify_org, notify_user
from app.services.routing import sync_route_status


def withdraw_listing(db: Session, listing: FoodListing, actor_id: int | None, reason: str, by_admin: bool = False) -> None:
    """Withdraw an uncollected listing, closing its open requests and active assignments."""
    now = utcnow()
    previous = listing.status.value
    listing.status = ListingStatus.withdrawn
    listing.closed_at = now
    affected_plans: set[int] = set()
    requests = db.query(DonationRequest).filter(DonationRequest.listing_id == listing.id).all()
    for req in requests:
        if req.status in (RequestStatus.pending, RequestStatus.approved):
            req.status = RequestStatus.expired
            notify_org(
                db,
                req.recipient_organization_id,
                NotificationType.system,
                "Listing withdrawn",
                f"'{listing.title}' was withdrawn before collection. Your request is now closed.",
                f"/listings/{listing.id}",
            )
    assignments = (
        db.query(CollectionAssignment)
        .filter(
            CollectionAssignment.listing_id == listing.id,
            CollectionAssignment.status.in_([AssignmentStatus.assigned, AssignmentStatus.accepted]),
        )
        .all()
    )
    for assignment in assignments:
        assignment.status = AssignmentStatus.cancelled
        assignment.cancelled_at = now
        if assignment.route_plan_id:
            affected_plans.add(assignment.route_plan_id)
        if assignment.volunteer_id:
            notify_user(
                db,
                assignment.volunteer_id,
                NotificationType.system,
                "Assignment cancelled",
                f"'{listing.title}' was withdrawn by the donor and no longer needs collection.",
                "/routes",
            )
    for plan_id in affected_plans:
        sync_route_status(db, plan_id)
    notify_org(
        db,
        listing.organization_id,
        NotificationType.system,
        "Listing withdrawn",
        f"'{listing.title}' has been withdrawn and is no longer visible to recipients.",
        f"/listings/{listing.id}",
    )
    log_audit(
        db,
        actor_id,
        "listing.admin_withdrawn" if by_admin else "listing.withdrawn",
        "food_listing",
        listing.id,
        {"previous_status": previous, "reason": reason},
    )
    db.flush()


def expire_overdue_listings(db: Session) -> int:
    """Lazy expiry sweep run by listing/request endpoints. Moves stale records through the real workflow."""
    now = utcnow()
    expired = (
        db.query(FoodListing)
        .filter(
            FoodListing.status.in_([ListingStatus.available, ListingStatus.reserved, ListingStatus.assigned]),
            FoodListing.safe_deadline < now,
        )
        .all()
    )
    changed = 0
    affected_plans: set[int] = set()
    for listing in expired:
        changed += 1
        previous = listing.status.value
        listing.status = ListingStatus.expired
        listing.closed_at = now

        requests = db.query(DonationRequest).filter(DonationRequest.listing_id == listing.id).all()
        for req in requests:
            if req.status in (RequestStatus.pending, RequestStatus.approved):
                req.status = RequestStatus.expired
                notify_org(
                    db,
                    req.recipient_organization_id,
                    NotificationType.system,
                    "Donation expired",
                    f"'{listing.title}' passed its safe collection deadline before collection was completed and is no longer available.",
                    f"/listings/{listing.id}",
                )

        assignments = (
            db.query(CollectionAssignment)
            .filter(
                CollectionAssignment.listing_id == listing.id,
                CollectionAssignment.status.in_([AssignmentStatus.assigned, AssignmentStatus.accepted]),
            )
            .all()
        )
        for assignment in assignments:
            assignment.status = AssignmentStatus.cancelled
            assignment.cancelled_at = now
            if assignment.route_plan_id:
                affected_plans.add(assignment.route_plan_id)
            if assignment.volunteer_id:
                notify_user(
                    db,
                    assignment.volunteer_id,
                    NotificationType.system,
                    "Assignment cancelled — deadline passed",
                    f"The safe collection deadline for '{listing.title}' passed. Do not collect this item; it has been closed.",
                    "/routes",
                )

        notify_org(
            db,
            listing.organization_id,
            NotificationType.system,
            "Listing expired",
            f"'{listing.title}' passed its safe collection deadline and was marked expired. It is no longer counted as rescued food.",
            f"/listings/{listing.id}",
        )
        log_audit(
            db,
            None,
            "listing.auto_expired",
            "food_listing",
            listing.id,
            {"previous_status": previous, "safe_deadline": listing.safe_deadline.isoformat()},
        )

    # Pending requests on listings that were withdrawn/redirected/expired elsewhere should not linger.
    stale_requests = (
        db.query(DonationRequest)
        .join(FoodListing, FoodListing.id == DonationRequest.listing_id)
        .filter(
            DonationRequest.status == RequestStatus.pending,
            FoodListing.status.in_([ListingStatus.expired, ListingStatus.withdrawn, ListingStatus.redirected]),
        )
        .all()
    )
    for req in stale_requests:
        req.status = RequestStatus.expired
        changed += 1

    if changed:
        db.flush()
        for plan_id in affected_plans:
            sync_route_status(db, plan_id)
        db.commit()
    return changed
