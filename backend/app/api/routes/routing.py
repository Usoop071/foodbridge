from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session, joinedload, selectinload

from app.api.deps import get_current_user, require_roles
from app.core.security import utcnow
from app.db.session import get_db
from app.models import (
    AssignmentStatus,
    CollectionAssignment,
    DeliveryRecord,
    DonationRequest,
    FoodListing,
    ListingStatus,
    NotificationType,
    RequestStatus,
    RoutePlan,
    RoutePlanStatus,
    User,
    UserRole,
    VolunteerProfile,
)
from app.schemas.donation import (
    AssignmentOut,
    AssignmentResult,
    DeliverIn,
    PickupIn,
    RoutePlanIn,
    RoutePlanOut,
    RoutePlanResult,
)
from app.services.audit import log_audit, notify_org, notify_user
from app.services.matching import recommend_volunteer
from app.services.routing import active_assignments_for_volunteer, build_route
from app.services.serializers import assignment_out, route_out
from app.services.workflow import expire_overdue_listings

router = APIRouter(tags=["RouteRescue"])


def _route_options():
    return (
        joinedload(RoutePlan.volunteer),
        selectinload(RoutePlan.assignments).joinedload(CollectionAssignment.listing).joinedload(FoodListing.organization),
        selectinload(RoutePlan.assignments).joinedload(CollectionAssignment.volunteer),
        selectinload(RoutePlan.assignments).joinedload(CollectionAssignment.delivery_record),
    )


def _load_route(db: Session, plan_id: int) -> RoutePlan | None:
    return db.query(RoutePlan).options(*_route_options()).filter(RoutePlan.id == plan_id).first()


def _load_assignment(db: Session, assignment_id: int) -> CollectionAssignment | None:
    return (
        db.query(CollectionAssignment)
        .options(
            joinedload(CollectionAssignment.listing).joinedload(FoodListing.organization),
            joinedload(CollectionAssignment.volunteer),
            joinedload(CollectionAssignment.route_plan),
            joinedload(CollectionAssignment.delivery_record),
        )
        .filter(CollectionAssignment.id == assignment_id)
        .first()
    )


def _approved_recipient_org_id(db: Session, listing_id: int) -> int | None:
    req = (
        db.query(DonationRequest)
        .filter(DonationRequest.listing_id == listing_id, DonationRequest.status.in_([RequestStatus.approved, RequestStatus.completed]))
        .order_by(DonationRequest.approved_at.desc())
        .first()
    )
    return req.recipient_organization_id if req else None


@router.get("/routes", response_model=list[RoutePlanOut])
def list_routes(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    expire_overdue_listings(db)
    if user.role == UserRole.recipient:
        raise HTTPException(status_code=403, detail="Route planning is available to donors, volunteers, and administrators")
    query = db.query(RoutePlan).options(*_route_options()).filter(RoutePlan.status.in_([RoutePlanStatus.active, RoutePlanStatus.completed]))
    if user.role == UserRole.volunteer:
        query = query.filter(RoutePlan.volunteer_id == user.id)
    elif user.role == UserRole.donor:
        plan_ids = (
            db.query(CollectionAssignment.route_plan_id)
            .join(FoodListing, FoodListing.id == CollectionAssignment.listing_id)
            .filter(FoodListing.organization_id == user.organization_id, CollectionAssignment.route_plan_id.isnot(None))
            .distinct()
        )
        query = query.filter(RoutePlan.id.in_(plan_ids))
    elif user.role == UserRole.admin:
        pass
    plans = query.order_by(RoutePlan.updated_at.desc()).limit(60).all()
    plans.sort(key=lambda plan: (0 if plan.status == RoutePlanStatus.active else 1, -plan.updated_at.timestamp()))
    return [route_out(plan) for plan in plans]


@router.post("/routing/plan", response_model=RoutePlanResult, status_code=201)
def plan_route(payload: RoutePlanIn, user: User = Depends(require_roles(UserRole.donor, UserRole.admin)), db: Session = Depends(get_db)):
    expire_overdue_listings(db)
    if payload.listing_id is None:
        raise HTTPException(status_code=422, detail="listing_id is required")
    listing = (
        db.query(FoodListing)
        .options(joinedload(FoodListing.organization))
        .filter(FoodListing.id == payload.listing_id)
        .first()
    )
    if listing is None:
        raise HTTPException(status_code=404, detail="Listing not found")
    if user.role == UserRole.donor and listing.organization_id != user.organization_id:
        raise HTTPException(status_code=403, detail="You can only dispatch pickups for your own listings")
    if listing.status == ListingStatus.assigned:
        raise HTTPException(status_code=409, detail="This listing already has an assigned volunteer. The volunteer can rebuild the route from their dashboard.")
    if listing.status != ListingStatus.reserved:
        raise HTTPException(status_code=409, detail="Approve a donation request before assigning a volunteer and planning the route")

    now = utcnow()
    if payload.volunteer_id is not None:
        volunteer = (
            db.query(User)
            .options(joinedload(User.volunteer_profile))
            .filter(User.id == payload.volunteer_id, User.role == UserRole.volunteer, User.is_active.is_(True))
            .first()
        )
        if volunteer is None or volunteer.volunteer_profile is None:
            raise HTTPException(status_code=422, detail="Selected volunteer is not an active volunteer")
        if not volunteer.volunteer_profile.is_available:
            raise HTTPException(status_code=422, detail="Selected volunteer is currently marked unavailable")
        if volunteer.volunteer_profile.max_capacity_kg < listing.quantity_kg:
            raise HTTPException(status_code=422, detail="Selected volunteer's carrying capacity is below the listing quantity")
    else:
        volunteer, _ = recommend_volunteer(db, listing)
    if volunteer is None:
        raise HTTPException(status_code=409, detail="No available volunteer can take this pickup right now. Adjust volunteer availability or try again later.")

    assignment = CollectionAssignment(listing_id=listing.id, volunteer_id=volunteer.id, status=AssignmentStatus.assigned, assigned_at=now)
    db.add(assignment)
    listing.status = ListingStatus.assigned
    db.flush()
    active = active_assignments_for_volunteer(db, volunteer.id, include=assignment)
    plan = build_route(db, volunteer, active)
    recipient_org_id = _approved_recipient_org_id(db, listing.id)
    notify_user(
        db,
        volunteer.id,
        NotificationType.assignment,
        "New collection assignment",
        f"Collect '{listing.title}' ({listing.quantity_kg:g} kg) from {listing.organization.name}, {listing.pickup_area}. Open RouteRescue to review and accept.",
        "/routes",
    )
    if recipient_org_id:
        notify_org(
            db,
            recipient_org_id,
            NotificationType.assignment,
            "Volunteer assigned",
            f"{volunteer.full_name} will collect '{listing.title}' and deliver it to your organization.",
            f"/listings/{listing.id}",
        )
    log_audit(
        db,
        user.id,
        "route.planned",
        "route_plan",
        plan.id,
        {"listing_ids": sorted({stop["listing_id"] for stop in plan.stops}), "volunteer_id": volunteer.id, "source": plan.source},
    )
    db.commit()
    loaded = _load_route(db, plan.id)
    return RoutePlanResult(route=route_out(loaded), message=f"{volunteer.full_name} assigned. Route planned across {len(loaded.assignments)} pickup(s).")


@router.post("/routing/reoptimize", response_model=RoutePlanResult)
def reoptimize_route(user: User = Depends(require_roles(UserRole.volunteer)), db: Session = Depends(get_db)):
    expire_overdue_listings(db)
    active = active_assignments_for_volunteer(db, user.id)
    if not active:
        raise HTTPException(status_code=409, detail="You have no assigned pickups waiting for collection to rebuild a route")
    volunteer = db.query(User).options(joinedload(User.volunteer_profile)).filter(User.id == user.id).first()
    plan = build_route(db, volunteer, active)
    log_audit(db, user.id, "route.reoptimized", "route_plan", plan.id, {"pickup_count": len(active), "source": plan.source})
    db.commit()
    loaded = _load_route(db, plan.id)
    return RoutePlanResult(route=route_out(loaded), message=f"Route rebuilt across {len(active)} active pickup(s), with urgent deadlines prioritized.")


@router.post("/assignments/{assignment_id}/accept", response_model=AssignmentResult)
def accept_assignment(assignment_id: int, user: User = Depends(require_roles(UserRole.volunteer)), db: Session = Depends(get_db)):
    expire_overdue_listings(db)
    assignment = _load_assignment(db, assignment_id)
    if assignment is None:
        raise HTTPException(status_code=404, detail="Assignment not found")
    if assignment.volunteer_id != user.id:
        raise HTTPException(status_code=403, detail="This assignment belongs to another volunteer")
    if assignment.status == AssignmentStatus.accepted:
        return AssignmentResult(assignment=assignment_out(assignment), listing_status=assignment.listing.status, message="Assignment already accepted.")
    if assignment.status != AssignmentStatus.assigned:
        raise HTTPException(status_code=409, detail=f"This assignment is {assignment.status.value} and cannot be accepted")
    if assignment.listing.status != ListingStatus.assigned:
        raise HTTPException(status_code=409, detail="This listing is no longer awaiting collection")
    assignment.status = AssignmentStatus.accepted
    assignment.accepted_at = utcnow()
    notify_org(
        db,
        assignment.listing.organization_id,
        NotificationType.system,
        "Volunteer accepted pickup",
        f"{user.full_name} accepted the collection assignment for '{assignment.listing.title}'.",
        f"/listings/{assignment.listing_id}",
    )
    recipient_org_id = _approved_recipient_org_id(db, assignment.listing_id)
    if recipient_org_id:
        notify_org(
            db,
            recipient_org_id,
            NotificationType.assignment,
            "Volunteer accepted pickup",
            f"{user.full_name} accepted '{assignment.listing.title}' and will collect it shortly.",
            f"/listings/{assignment.listing_id}",
        )
    log_audit(db, user.id, "assignment.accepted", "collection_assignment", assignment.id, {"listing_id": assignment.listing_id})
    db.commit()
    return AssignmentResult(assignment=assignment_out(_load_assignment(db, assignment.id)), listing_status=ListingStatus.assigned, message="Assignment accepted. Confirm pickup only after inspecting the food at the donor.")


@router.post("/assignments/{assignment_id}/pickup", response_model=AssignmentResult)
def confirm_pickup(assignment_id: int, payload: PickupIn, user: User = Depends(require_roles(UserRole.volunteer)), db: Session = Depends(get_db)):
    expire_overdue_listings(db)
    assignment = _load_assignment(db, assignment_id)
    if assignment is None:
        raise HTTPException(status_code=404, detail="Assignment not found")
    if assignment.volunteer_id != user.id:
        raise HTTPException(status_code=403, detail="This assignment belongs to another volunteer")
    if assignment.status != AssignmentStatus.accepted:
        raise HTTPException(status_code=409, detail="Accept the assignment before confirming pickup")
    if assignment.listing.status != ListingStatus.assigned:
        raise HTTPException(status_code=409, detail="This listing is not in an assigned state")
    if not payload.condition_confirmed:
        raise HTTPException(status_code=422, detail="You must confirm that you inspected the food and packaging at pickup")
    now = utcnow()
    assignment.status = AssignmentStatus.picked_up
    assignment.picked_up_at = now
    assignment.listing.status = ListingStatus.collected
    record = assignment.delivery_record or DeliveryRecord(assignment_id=assignment.id, quantity_kg=assignment.listing.quantity_kg)
    if assignment.delivery_record is None:
        db.add(record)
    record.picked_up_at = now
    record.quantity_kg = assignment.listing.quantity_kg
    record.pickup_condition_note = (payload.note or "").strip() or None

    recipient_org_id = _approved_recipient_org_id(db, assignment.listing_id)
    if recipient_org_id:
        notify_org(
            db,
            recipient_org_id,
            NotificationType.pickup,
            "Your donation is on the way",
            f"{user.full_name} collected '{assignment.listing.title}' ({assignment.listing.quantity_kg:g} kg) and is delivering it to your organization.",
            f"/requests",
        )
    notify_org(
        db,
        assignment.listing.organization_id,
        NotificationType.pickup,
        "Pickup confirmed",
        f"{user.full_name} collected '{assignment.listing.title}'.",
        f"/listings/{assignment.listing_id}",
    )
    log_audit(db, user.id, "assignment.picked_up", "collection_assignment", assignment.id, {"listing_id": assignment.listing_id, "quantity_kg": assignment.listing.quantity_kg})
    db.commit()
    return AssignmentResult(
        assignment=assignment_out(_load_assignment(db, assignment.id)),
        listing_status=ListingStatus.collected,
        message="Pickup confirmed. Deliver the food to the recipient, then confirm delivery.",
    )


@router.post("/assignments/{assignment_id}/deliver", response_model=AssignmentResult)
def confirm_delivery(assignment_id: int, payload: DeliverIn, user: User = Depends(require_roles(UserRole.volunteer)), db: Session = Depends(get_db)):
    assignment = _load_assignment(db, assignment_id)
    if assignment is None:
        raise HTTPException(status_code=404, detail="Assignment not found")
    if assignment.volunteer_id != user.id:
        raise HTTPException(status_code=403, detail="This assignment belongs to another volunteer")
    if assignment.status != AssignmentStatus.picked_up:
        raise HTTPException(status_code=409, detail="Confirm pickup before confirming delivery")
    if assignment.listing.status != ListingStatus.collected:
        raise HTTPException(status_code=409, detail="This listing is not in a collected state")
    if not payload.condition_confirmed:
        raise HTTPException(status_code=422, detail="You must confirm that the food was handed over in a condition fit for inspection")
    now = utcnow()
    assignment.status = AssignmentStatus.delivered
    assignment.delivered_at = now
    assignment.listing.status = ListingStatus.delivered
    record = assignment.delivery_record
    if record is None:
        record = DeliveryRecord(assignment_id=assignment.id, quantity_kg=assignment.listing.quantity_kg)
        db.add(record)
    record.delivered_at = now
    record.delivery_note = (payload.note or "").strip() or None

    recipient_org_id = _approved_recipient_org_id(db, assignment.listing_id)
    if recipient_org_id:
        notify_org(
            db,
            recipient_org_id,
            NotificationType.delivery,
            "Delivery awaiting your confirmation",
            f"{user.full_name} marked '{assignment.listing.title}' ({assignment.listing.quantity_kg:g} kg) as delivered. Inspect it and confirm receipt to complete the rescue.",
            "/requests",
        )
    notify_org(
        db,
        assignment.listing.organization_id,
        NotificationType.delivery,
        "Delivery marked complete",
        f"'{assignment.listing.title}' was delivered to the recipient. It counts as rescued once the recipient confirms receipt.",
        "/analytics",
    )
    log_audit(db, user.id, "assignment.delivered", "collection_assignment", assignment.id, {"listing_id": assignment.listing_id})
    db.commit()
    return AssignmentResult(
        assignment=assignment_out(_load_assignment(db, assignment.id)),
        listing_status=ListingStatus.delivered,
        message="Delivery recorded. The recipient must confirm receipt before this counts as successfully distributed food.",
    )
