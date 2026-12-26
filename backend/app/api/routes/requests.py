from fastapi import APIRouter, Depends, HTTPException, Query, status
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
    User,
    UserRole,
)
from app.schemas.donation import (
    ApproveIn,
    ApproveResult,
    ReceiptIn,
    ReceiptResult,
    RejectIn,
    RequestOut,
)
from app.schemas.listing import ListingOut
from app.services.audit import log_audit, notify_org, notify_user
from app.services.matching import recommend_volunteer
from app.services.routing import active_assignments_for_volunteer, build_route, sync_route_status
from app.services.serializers import assignment_out, listing_out, request_out, route_out
from app.services.workflow import expire_overdue_listings

router = APIRouter(prefix="/requests", tags=["donation requests"])


def _request_options():
    return (
        joinedload(DonationRequest.listing).joinedload(FoodListing.organization),
        joinedload(DonationRequest.recipient_organization),
        joinedload(DonationRequest.requested_by),
    )


def _load_request(db: Session, request_id: int) -> DonationRequest | None:
    return db.query(DonationRequest).options(*_request_options()).filter(DonationRequest.id == request_id).first()


def _load_listing(db: Session, listing_id: int) -> FoodListing:
    return (
        db.query(FoodListing)
        .options(
            joinedload(FoodListing.organization),
            selectinload(FoodListing.assignments).joinedload(CollectionAssignment.volunteer),
            selectinload(FoodListing.assignments).joinedload(CollectionAssignment.delivery_record),
            selectinload(FoodListing.assignments).joinedload(CollectionAssignment.route_plan),
            selectinload(FoodListing.requests),
        )
        .filter(FoodListing.id == listing_id)
        .first()
    )


def _load_route(db: Session, plan_id: int) -> RoutePlan | None:
    return (
        db.query(RoutePlan)
        .options(
            joinedload(RoutePlan.volunteer),
            selectinload(RoutePlan.assignments).joinedload(CollectionAssignment.listing).joinedload(FoodListing.organization),
            selectinload(RoutePlan.assignments).joinedload(CollectionAssignment.volunteer),
            selectinload(RoutePlan.assignments).joinedload(CollectionAssignment.delivery_record),
        )
        .filter(RoutePlan.id == plan_id)
        .first()
    )


@router.get("", response_model=list[RequestOut])
def list_requests(
    status_filter: str | None = Query(default=None, alias="status"),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    expire_overdue_listings(db)
    query = db.query(DonationRequest).options(*_request_options())
    if user.role == UserRole.donor:
        query = query.join(FoodListing, FoodListing.id == DonationRequest.listing_id).filter(FoodListing.organization_id == user.organization_id)
    elif user.role == UserRole.recipient:
        query = query.filter(DonationRequest.recipient_organization_id == user.organization_id)
    elif user.role == UserRole.admin:
        pass
    else:
        return []
    if status_filter:
        try:
            query = query.filter(DonationRequest.status == RequestStatus(status_filter))
        except ValueError:
            raise HTTPException(status_code=422, detail="Unknown request status")
    rows = query.order_by(DonationRequest.created_at.desc()).limit(300).all()
    return [request_out(row) for row in rows]


@router.get("/{request_id}", response_model=RequestOut)
def get_request(request_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    req = _load_request(db, request_id)
    if req is None:
        raise HTTPException(status_code=404, detail="Request not found")
    allowed = (
        user.role == UserRole.admin
        or (user.role == UserRole.recipient and req.recipient_organization_id == user.organization_id)
        or (user.role == UserRole.donor and req.listing.organization_id == user.organization_id)
    )
    if not allowed:
        raise HTTPException(status_code=404, detail="Request not found")
    return request_out(req)


@router.post("/{request_id}/approve", response_model=ApproveResult)
def approve_request(
    request_id: int,
    payload: ApproveIn,
    user: User = Depends(require_roles(UserRole.donor, UserRole.admin)),
    db: Session = Depends(get_db),
):
    expire_overdue_listings(db)
    req = _load_request(db, request_id)
    if req is None:
        raise HTTPException(status_code=404, detail="Request not found")
    if user.role == UserRole.donor and req.listing.organization_id != user.organization_id:
        raise HTTPException(status_code=403, detail="You can only respond to requests for your own listings")
    if req.status != RequestStatus.pending:
        raise HTTPException(status_code=409, detail=f"This request is already {req.status.value}")
    listing = _load_listing(db, req.listing_id)
    now = utcnow()
    if listing.status != ListingStatus.available or listing.safe_deadline <= now:
        raise HTTPException(status_code=409, detail="This listing is no longer available for approval")

    # The donor/admin chooses how to distribute: hold the listing and pick a
    # volunteer later, assign an explicitly selected volunteer, or explicitly
    # opt in to automatic recommendation. Nothing is auto-dispatched by default.
    chosen = None
    if payload.volunteer_id is not None:
        chosen = (
            db.query(User)
            .options(joinedload(User.volunteer_profile))
            .filter(User.id == payload.volunteer_id, User.role == UserRole.volunteer, User.is_active.is_(True))
            .first()
        )
        if chosen is None or chosen.volunteer_profile is None:
            raise HTTPException(status_code=422, detail="Selected volunteer is not an active volunteer")
        if not chosen.volunteer_profile.is_available:
            raise HTTPException(status_code=422, detail="Selected volunteer is currently marked unavailable")
        if chosen.volunteer_profile.max_capacity_kg < listing.quantity_kg:
            raise HTTPException(status_code=422, detail="Selected volunteer's carrying capacity is below the listing quantity")
        if len(active_assignments_for_volunteer(db, chosen.id)) >= 4:
            raise HTTPException(status_code=422, detail="Selected volunteer already has 4 active stops")
    elif payload.auto_assign:
        chosen, _ = recommend_volunteer(db, listing)

    # Approve this request and close competing pending requests.
    req.status = RequestStatus.approved
    req.approved_at = now
    req.decision_note = payload.decision_note
    for other in listing.requests:
        if other.id != req.id and other.status == RequestStatus.pending:
            other.status = RequestStatus.rejected
            other.rejected_at = now
            other.decision_note = "Another request was approved for this listing."
            notify_org(
                db,
                other.recipient_organization_id,
                NotificationType.rejection,
                "Request not selected",
                f"Another organization's request for '{listing.title}' was approved. The listing is no longer available.",
                f"/listings/{listing.id}",
            )
    listing.status = ListingStatus.reserved
    db.flush()

    assignment = None
    route = None
    dispatch_note = ""
    if chosen is not None:
        assignment = CollectionAssignment(
            listing_id=listing.id,
            volunteer_id=chosen.id,
            status=AssignmentStatus.assigned,
            assigned_at=now,
        )
        db.add(assignment)
        listing.status = ListingStatus.assigned
        db.flush()
        active = active_assignments_for_volunteer(db, chosen.id, include=assignment)
        route = build_route(db, chosen, active)
        dispatch_note = f" {chosen.full_name} has been assigned and the collection route is ready."
        notify_user(
            db,
            chosen.id,
            NotificationType.assignment,
            "New collection assignment",
            f"Collect '{listing.title}' ({listing.quantity_kg:g} kg) from {listing.organization.name}, {listing.pickup_area}, before {listing.safe_deadline:%b %d, %I:%M %p} UTC. Accept the assignment to begin.",
            "/routes",
        )
        notify_org(
            db,
            req.recipient_organization_id,
            NotificationType.approval,
            "Request approved — collection arranged",
            f"Your request for '{listing.title}' was approved. {chosen.full_name} will collect it; you will be notified when it is on the way." + dispatch_note,
            f"/listings/{listing.id}",
        )
        log_audit(db, user.id, "route.planned", "route_plan", route.id, {"listing_ids": sorted({s["listing_id"] for s in route.stops}), "volunteer_id": chosen.id, "source": route.source})
    elif payload.auto_assign:
        dispatch_note = " No volunteer is currently available; the listing is reserved and can be dispatched later."
        notify_org(
            db,
            req.recipient_organization_id,
            NotificationType.approval,
            "Request approved",
            f"Your request for '{listing.title}' was approved. The donor is arranging a volunteer for collection.",
            f"/listings/{listing.id}",
        )
        notify_org(
            db,
            listing.organization_id,
            NotificationType.assignment,
            "Volunteer needed",
            f"'{listing.title}' is approved and reserved, but no volunteer was available automatically. Choose a volunteer from the listing page to dispatch it.",
            f"/listings/{listing.id}",
        )
    else:
        dispatch_note = " The listing is reserved; choose a volunteer from the listing page or RouteRescue when ready."
        notify_org(
            db,
            req.recipient_organization_id,
            NotificationType.approval,
            "Request approved",
            f"Your request for '{listing.title}' was approved. The donor will arrange collection.",
            f"/listings/{listing.id}",
        )

    log_audit(
        db,
        user.id,
        "request.approved",
        "donation_request",
        req.id,
        {"listing_id": listing.id, "auto_assign": payload.auto_assign, "volunteer_id": chosen.id if chosen else None, "route_plan_id": route.id if route else None},
    )
    db.commit()

    req = _load_request(db, req.id)
    listing = _load_listing(db, listing.id)
    route_payload = None
    if route is not None:
        loaded_route = _load_route(db, route.id)
        route_payload = route_out(loaded_route)
        assignment_payload = assignment_out(next(a for a in loaded_route.assignments if a.id == assignment.id)) if assignment else None
    else:
        assignment_payload = None
    return ApproveResult(
        request=request_out(req),
        listing=listing_out(listing, user),
        assignment=assignment_payload,
        route=route_payload,
        message=f"Request approved and {req.quantity_kg:g} kg reserved for {req.recipient_organization.name}.{dispatch_note}",
    )


@router.post("/{request_id}/reject", response_model=RequestOut)
def reject_request(
    request_id: int,
    payload: RejectIn,
    user: User = Depends(require_roles(UserRole.donor, UserRole.admin)),
    db: Session = Depends(get_db),
):
    req = _load_request(db, request_id)
    if req is None:
        raise HTTPException(status_code=404, detail="Request not found")
    if user.role == UserRole.donor and req.listing.organization_id != user.organization_id:
        raise HTTPException(status_code=403, detail="You can only respond to requests for your own listings")
    if req.status != RequestStatus.pending:
        raise HTTPException(status_code=409, detail=f"This request is already {req.status.value}")
    req.status = RequestStatus.rejected
    req.rejected_at = utcnow()
    req.decision_note = payload.decision_note
    notify_org(
        db,
        req.recipient_organization_id,
        NotificationType.rejection,
        "Request declined",
        f"Your request for '{req.listing.title}' was declined." + (f" Note: {payload.decision_note}" if payload.decision_note else ""),
        f"/listings/{req.listing_id}",
    )
    log_audit(db, user.id, "request.rejected", "donation_request", req.id, {"listing_id": req.listing_id})
    db.commit()
    return request_out(_load_request(db, req.id))


@router.post("/{request_id}/cancel", response_model=RequestOut)
def cancel_request(request_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    req = _load_request(db, request_id)
    if req is None:
        raise HTTPException(status_code=404, detail="Request not found")
    if user.role != UserRole.admin and not (user.role == UserRole.recipient and req.recipient_organization_id == user.organization_id):
        raise HTTPException(status_code=403, detail="You can only cancel your organization's requests")
    if req.status != RequestStatus.pending:
        raise HTTPException(status_code=409, detail="Only pending requests can be cancelled. Contact the donor to withdraw an approved request.")
    req.status = RequestStatus.cancelled
    notify_org(
        db,
        req.listing.organization_id,
        NotificationType.system,
        "Request cancelled",
        f"{req.recipient_organization.name} cancelled its request for '{req.listing.title}'.",
        f"/listings/{req.listing_id}",
    )
    log_audit(db, user.id, "request.cancelled", "donation_request", req.id, {"listing_id": req.listing_id})
    db.commit()
    return request_out(_load_request(db, req.id))


@router.post("/{request_id}/confirm-receipt", response_model=ReceiptResult)
def confirm_receipt(
    request_id: int,
    payload: ReceiptIn,
    user: User = Depends(require_roles(UserRole.recipient)),
    db: Session = Depends(get_db),
):
    req = _load_request(db, request_id)
    if req is None:
        raise HTTPException(status_code=404, detail="Request not found")
    if req.recipient_organization_id != user.organization_id:
        raise HTTPException(status_code=403, detail="Only the receiving organization can confirm receipt")
    if req.status != RequestStatus.approved:
        raise HTTPException(status_code=409, detail=f"This request is {req.status.value} and cannot be confirmed")
    if not payload.condition_accepted:
        raise HTTPException(status_code=422, detail="Receipt can only be confirmed after the recipient accepts the delivered food's condition. Report the issue to the donor instead.")
    listing = _load_listing(db, req.listing_id)
    if listing.status != ListingStatus.delivered:
        raise HTTPException(status_code=409, detail="Receipt can only be confirmed after the volunteer has delivered the food")
    assignment = next((a for a in listing.assignments if a.volunteer_id is not None and a.status == AssignmentStatus.delivered), None)
    if assignment is None:
        raise HTTPException(status_code=409, detail="No delivered assignment was found for this listing")
    now = utcnow()
    record = assignment.delivery_record or DeliveryRecord(assignment_id=assignment.id, quantity_kg=listing.quantity_kg)
    if assignment.delivery_record is None:
        db.add(record)
    record.received_at = now
    record.received_by_name = payload.received_by_name.strip()
    record.receipt_note = (payload.note or "").strip() or None

    assignment.status = AssignmentStatus.completed
    assignment.completed_at = now
    req.status = RequestStatus.completed
    req.completed_at = now
    listing.status = ListingStatus.completed
    listing.completed_at = now
    listing.closed_at = now
    sync_route_status(db, assignment.route_plan_id)

    # Other pending requests for this listing would already have been rejected at approval.
    notify_org(
        db,
        listing.organization_id,
        NotificationType.completed,
        "Delivery confirmed — thank you",
        f"{req.recipient_organization.name} confirmed receipt of {listing.quantity_kg:g} kg from '{listing.title}'. This quantity now counts as rescued food.",
        "/analytics",
    )
    if assignment.volunteer_id:
        notify_user(
            db,
            assignment.volunteer_id,
            NotificationType.completed,
            "Delivery confirmed",
            f"{req.recipient_organization.name} confirmed receipt of '{listing.title}'. Your assignment is complete.",
            "/analytics",
        )
    log_audit(
        db,
        user.id,
        "delivery.receipt_confirmed",
        "donation_request",
        req.id,
        {"listing_id": listing.id, "assignment_id": assignment.id, "quantity_kg": listing.quantity_kg, "received_by": payload.received_by_name.strip()},
    )
    db.commit()
    return ReceiptResult(
        request=request_out(_load_request(db, req.id)),
        listing=ListingOut.model_validate(listing_out(_load_listing(db, listing.id), user)),
        message=f"Receipt confirmed. {listing.quantity_kg:g} kg is now recorded as successfully distributed.",
    )
