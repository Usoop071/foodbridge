from datetime import datetime, timedelta
from types import SimpleNamespace

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import func, or_
from sqlalchemy.orm import Session, joinedload

from app.api.deps import get_current_user, require_roles
from app.core.security import utcnow
from app.db.session import get_db
from app.models import (
    AssignmentStatus,
    CollectionAssignment,
    DonationMatch,
    DonationRequest,
    FoodCategory,
    FoodListing,
    ListingReport,
    ListingStatus,
    NotificationType,
    Organization,
    RecipientProfile,
    ReportStatus,
    RequestStatus,
    User,
    UserRole,
    VerificationStatus,
    WasteProcessingRecord,
)
from app.schemas.donation import (
    MatchOut,
    RedirectIn,
    ReportCreate,
    RequestCreate,
    RequestOut,
    WasteDecisionOut,
    WasteProcessingOut,
)
from app.schemas.listing import ListingCreate, ListingOut, ListingUpdate
from app.services.audit import log_audit, notify_admins, notify_org, notify_user
from app.services.foodcycle import assess_food
from app.services.geo import haversine_km
from app.services.matching import (
    available_capacity_kg,
    compute_matches,
    recommend_volunteer,
    score_recipient,
)
from app.services.routing import sync_route_status
from app.services.serializers import listing_out, processing_out, request_out
from app.services.workflow import expire_overdue_listings, withdraw_listing

router = APIRouter(prefix="/listings", tags=["listings"])

ACTIVE_LISTING_STATUSES = {ListingStatus.available, ListingStatus.reserved, ListingStatus.assigned}
RESTRICTED_FROM_WITHDRAW = {ListingStatus.collected, ListingStatus.delivered, ListingStatus.completed, ListingStatus.expired, ListingStatus.withdrawn, ListingStatus.redirected}


def _load_listing(db: Session, listing_id: int) -> FoodListing | None:
    return (
        db.query(FoodListing)
        .options(joinedload(FoodListing.organization))
        .filter(FoodListing.id == listing_id)
        .first()
    )


def _require_owner(listing: FoodListing, user: User):
    if user.role == UserRole.admin:
        return
    if user.role != UserRole.donor or listing.organization_id != user.organization_id:
        raise HTTPException(status_code=403, detail="You can only manage listings owned by your organization")


def _recipient_match(db: Session, listing: FoodListing, user: User) -> dict | None:
    if user.role != UserRole.recipient or user.organization is None:
        return None
    org = (
        db.query(Organization)
        .options(joinedload(Organization.recipient_profile))
        .filter(Organization.id == user.organization_id)
        .first()
    )
    if org is None or org.recipient_profile is None:
        return None
    return score_recipient(db, listing, org)


@router.get("", response_model=list[ListingOut])
def list_listings(
    status_filter: str | None = Query(default=None, alias="status"),
    category: str | None = Query(default=None),
    search: str | None = Query(default=None, max_length=100),
    max_distance_km: float | None = Query(default=None, gt=0, le=100),
    sort: str = Query(default="auto"),
    limit: int = Query(default=100, ge=1, le=200),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    expire_overdue_listings(db)
    now = utcnow()
    query = db.query(FoodListing).options(joinedload(FoodListing.organization))
    match_map: dict[int, dict] = {}

    if user.role == UserRole.donor:
        query = query.filter(FoodListing.organization_id == user.organization_id)
        if status_filter:
            query = query.filter(FoodListing.status == status_filter)
    elif user.role == UserRole.recipient:
        if user.organization_id is None:
            return []
        query = query.filter(
            FoodListing.status == ListingStatus.available,
            FoodListing.organization_id != user.organization_id,
            FoodListing.safe_deadline > now,
        )
    elif user.role == UserRole.volunteer:
        query = query.filter(FoodListing.status == ListingStatus.available, FoodListing.safe_deadline > now)
    else:
        if status_filter:
            query = query.filter(FoodListing.status == status_filter)

    if user.role in (UserRole.donor, UserRole.admin) and status_filter and user.role == UserRole.admin:
        query = query.filter(FoodListing.status == status_filter)
    if category:
        try:
            query = query.filter(FoodListing.category == FoodCategory(category))
        except ValueError:
            raise HTTPException(status_code=422, detail="Unknown food category")
    if search:
        like = f"%{search.strip()}%"
        query = query.join(Organization, Organization.id == FoodListing.organization_id).filter(
            or_(
                FoodListing.title.ilike(like),
                FoodListing.pickup_area.ilike(like),
                FoodListing.description.ilike(like),
                Organization.name.ilike(like),
            )
        )

    rows = query.order_by(FoodListing.created_at.desc()).limit(200).all()

    if user.role == UserRole.recipient:
        org = (
            db.query(Organization)
            .options(joinedload(Organization.recipient_profile))
            .filter(Organization.id == user.organization_id)
            .first()
        )
        if org and org.recipient_profile:
            scored_rows = []
            for listing in rows:
                scored = score_recipient(db, listing, org, now=now)
                match_map[listing.id] = scored
                if max_distance_km is not None and scored["distance_km"] > max_distance_km:
                    continue
                scored_rows.append((listing, scored))
            if sort == "deadline":
                scored_rows.sort(key=lambda pair: pair[0].safe_deadline)
            elif sort == "distance":
                scored_rows.sort(key=lambda pair: pair[1]["distance_km"])
            elif sort == "newest":
                scored_rows.sort(key=lambda pair: pair[0].created_at, reverse=True)
            else:
                scored_rows.sort(key=lambda pair: (not pair[1]["eligible"], -pair[1]["score"], pair[0].safe_deadline))
            rows = [pair[0] for pair in scored_rows[:limit]]
        else:
            rows = rows[:limit]
    elif user.role == UserRole.volunteer and user.volunteer_profile is not None:
        profile = user.volunteer_profile
        filtered = []
        for listing in rows:
            distance = haversine_km(listing.latitude, listing.longitude, profile.base_latitude, profile.base_longitude)
            if max_distance_km is not None and distance > max_distance_km:
                continue
            filtered.append((listing, distance))
        filtered.sort(key=lambda pair: (pair[0].safe_deadline if sort == "deadline" else pair[1]))
        rows = [pair[0] for pair in filtered[:limit]]
    else:
        rows = rows[:limit]

    result = []
    for listing in rows:
        out = listing_out(listing, user, match_map.get(listing.id))
        result.append(out)
    return result


@router.post("", response_model=ListingOut, status_code=status.HTTP_201_CREATED)
def create_listing(payload: ListingCreate, user: User = Depends(require_roles(UserRole.donor)), db: Session = Depends(get_db)):
    org = (
        db.query(Organization)
        .options(joinedload(Organization.donor_profile))
        .filter(Organization.id == user.organization_id)
        .first()
    )
    if org is None:
        raise HTTPException(status_code=400, detail="Your account is not linked to a donor organization")
    if org.verification_status != VerificationStatus.verified:
        raise HTTPException(
            status_code=403,
            detail="Your organization must be verified by a platform administrator before publishing surplus food.",
        )
    listing = FoodListing(
        organization_id=org.id,
        created_by_id=user.id,
        title=payload.title.strip(),
        description=(payload.description or "").strip() or None,
        category=payload.category,
        quantity_kg=payload.quantity_kg,
        servings=payload.servings,
        allergens=(payload.allergens or "").strip() or None,
        storage_type=payload.storage_type,
        requires_refrigeration=payload.requires_refrigeration or payload.storage_type.value in ("refrigerated", "frozen"),
        package_condition=payload.package_condition,
        handling_notes=(payload.handling_notes or "").strip() or None,
        prepared_at=payload.prepared_at,
        safe_deadline=payload.safe_deadline,
        pickup_address=(payload.pickup_address or org.address).strip(),
        pickup_area=(payload.pickup_area or org.area).strip(),
        pickup_instructions=(payload.pickup_instructions or (org.donor_profile.pickup_instructions if org.donor_profile else "") or "").strip() or None,
        latitude=payload.latitude if payload.latitude is not None else org.latitude,
        longitude=payload.longitude if payload.longitude is not None else org.longitude,
        status=ListingStatus.available,
    )
    db.add(listing)
    db.flush()
    listing.organization = org
    compute_matches(db, listing, persist=True)
    log_audit(db, user.id, "listing.created", "food_listing", listing.id, {"title": listing.title, "quantity_kg": listing.quantity_kg, "category": listing.category.value})
    db.commit()
    db.refresh(listing)
    return listing_out(listing, user)


@router.get("/{listing_id}", response_model=ListingOut)
def get_listing(listing_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    expire_overdue_listings(db)
    listing = _load_listing(db, listing_id)
    if listing is None:
        raise HTTPException(status_code=404, detail="Listing not found")
    if user.role == UserRole.donor and listing.organization_id != user.organization_id:
        raise HTTPException(status_code=404, detail="Listing not found")
    if user.role == UserRole.recipient and listing.status == ListingStatus.withdrawn:
        raise HTTPException(status_code=404, detail="Listing not found")
    match = _recipient_match(db, listing, user)
    out = listing_out(listing, user, match)
    if user.role == UserRole.admin:
        out.open_reports = (
            db.query(func.count(ListingReport.id))
            .filter(ListingReport.listing_id == listing.id, ListingReport.status == ReportStatus.open)
            .scalar()
            or 0
        )
    return out


@router.patch("/{listing_id}", response_model=ListingOut)
def update_listing(listing_id: int, payload: ListingUpdate, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    listing = _load_listing(db, listing_id)
    if listing is None:
        raise HTTPException(status_code=404, detail="Listing not found")
    _require_owner(listing, user)
    if listing.status != ListingStatus.available:
        raise HTTPException(status_code=409, detail="Only available listings can be edited. Withdraw and relist if details changed.")
    updates = payload.model_dump(exclude_unset=True)
    if "safe_deadline" in updates and updates["safe_deadline"] is not None:
        if updates["safe_deadline"] <= listing.prepared_at:
            raise HTTPException(status_code=422, detail="Safe collection deadline must be after preparation time")
        if updates["safe_deadline"] <= utcnow():
            raise HTTPException(status_code=422, detail="Safe collection deadline must be in the future")
    if "quantity_kg" in updates and updates["quantity_kg"] is not None:
        oversized = [
            r
            for r in listing.requests
            if r.status == RequestStatus.pending and r.quantity_kg > updates["quantity_kg"] + 1e-6
        ]
        for req in oversized:
            req.status = RequestStatus.expired
            notify_org(
                db,
                req.recipient_organization_id,
                NotificationType.system,
                "Request closed after listing update",
                f"The donor reduced the quantity for '{listing.title}' below your requested amount.",
                f"/listings/{listing.id}",
            )
    for field, value in updates.items():
        if isinstance(value, str):
            value = value.strip() or None
        setattr(listing, field, value)
    if listing.storage_type.value in ("refrigerated", "frozen"):
        listing.requires_refrigeration = True
    db.flush()
    compute_matches(db, listing, persist=True)
    log_audit(db, user.id, "listing.updated", "food_listing", listing.id, {"fields": sorted(updates.keys())})
    db.commit()
    db.refresh(listing)
    return listing_out(listing, user)


@router.post("/{listing_id}/withdraw", response_model=ListingOut)
def withdraw(listing_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    listing = _load_listing(db, listing_id)
    if listing is None:
        raise HTTPException(status_code=404, detail="Listing not found")
    _require_owner(listing, user)
    if listing.status in RESTRICTED_FROM_WITHDRAW:
        raise HTTPException(status_code=409, detail=f"A {listing.status.value} listing cannot be withdrawn")
    withdraw_listing(db, listing, user.id, "Withdrawn by donor" if user.role == UserRole.donor else "Withdrawn by administrator", by_admin=user.role == UserRole.admin)
    db.commit()
    db.refresh(listing)
    return listing_out(listing, user)


@router.get("/{listing_id}/matches", response_model=list[MatchOut])
def get_matches(listing_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    listing = _load_listing(db, listing_id)
    if listing is None:
        raise HTTPException(status_code=404, detail="Listing not found")
    _require_owner(listing, user)
    if listing.status not in ACTIVE_LISTING_STATUSES:
        raise HTTPException(status_code=409, detail="Matching is only available for active listings")
    results = compute_matches(db, listing, persist=True)
    log_audit(db, user.id, "matching.refreshed", "food_listing", listing.id, {"candidates": len(results)})
    db.commit()
    return [MatchOut(listing_id=listing.id, **item) for item in results]


@router.get("/{listing_id}/volunteers")
def get_volunteer_candidates(listing_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    listing = _load_listing(db, listing_id)
    if listing is None:
        raise HTTPException(status_code=404, detail="Listing not found")
    _require_owner(listing, user)
    if listing.status not in (ListingStatus.available, ListingStatus.reserved):
        raise HTTPException(status_code=409, detail="Volunteer recommendations are only available before pickup is assigned")
    _, ranked = recommend_volunteer(db, listing)
    return {"recommended": ranked, "note": "Volunteers are ranked by distance to pickup, current load, and carrying capacity. Up to 4 active stops per volunteer."}


@router.post("/{listing_id}/redirect", response_model=WasteProcessingOut)
def redirect_to_waste(listing_id: int, payload: RedirectIn, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    listing = _load_listing(db, listing_id)
    if listing is None:
        raise HTTPException(status_code=404, detail="Listing not found")
    _require_owner(listing, user)
    if listing.status not in ACTIVE_LISTING_STATUSES:
        raise HTTPException(status_code=409, detail=f"A {listing.status.value} listing cannot be redirected to waste processing")
    now = utcnow()
    if payload.assessment is not None:
        if payload.assessment.listing_id is not None and payload.assessment.listing_id != listing.id:
            raise HTTPException(status_code=422, detail="Assessment refers to a different listing")
        if payload.assessment.category != listing.category:
            raise HTTPException(status_code=422, detail="Assessment category must match the listing category")
        assessment_input = payload.assessment
    else:
        assessment_input = SimpleNamespace(
            listing_id=listing.id,
            category=listing.category,
            condition="good",
            storage_history=listing.storage_type.value if listing.storage_type.value in ("ambient", "refrigerated", "frozen") else "unknown",
            hours_since_prep=max(0.0, (now - listing.prepared_at).total_seconds() / 3600.0),
            package_integrity=listing.package_condition if listing.package_condition in ("sealed", "damaged", "opened") else "sealed",
            temperature_abuse=False,
            off_odor=False,
            visible_mold=False,
            notes="Default screening inputs generated from the listing because no manual assessment was supplied.",
        )
    decision = assess_food(assessment_input, listing)
    if payload.pathway == "animal_feed" and decision["decision"] != "requires_inspection":
        # Animal feed is intentionally never auto-recommended by FoodCycle; it requires a documented inspection.
        raise HTTPException(status_code=422, detail="Animal-feed routing requires a documented inspection outcome from the receiving processor")

    for req in db.query(DonationRequest).filter(DonationRequest.listing_id == listing.id, DonationRequest.status.in_([RequestStatus.pending, RequestStatus.approved])).all():
        req.status = RequestStatus.expired
        notify_org(
            db,
            req.recipient_organization_id,
            NotificationType.system,
            "Listing redirected to waste processing",
            f"'{listing.title}' is no longer available for donation. FoodCycle routed it to {payload.pathway.value.replace('_', ' ')}.",
            f"/listings/{listing.id}",
        )
    affected_plans = set()
    for assignment in listing.assignments:
        if assignment.status in (AssignmentStatus.assigned, AssignmentStatus.accepted):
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
                    f"'{listing.title}' was redirected to waste processing and no longer needs collection.",
                    "/routes",
                )
    for plan_id in affected_plans:
        sync_route_status(db, plan_id)

    listing.status = ListingStatus.redirected
    listing.closed_at = now
    record = db.query(WasteProcessingRecord).filter(WasteProcessingRecord.listing_id == listing.id).first()
    snapshot = dict(decision)
    if payload.assessment is not None:
        snapshot["assessment"] = payload.assessment.model_dump(mode="json")
    if record is None:
        record = WasteProcessingRecord(listing_id=listing.id, quantity_kg=listing.quantity_kg, pathway=payload.pathway)
        db.add(record)
    record.pathway = payload.pathway
    record.quantity_kg = listing.quantity_kg
    record.status = "recorded"
    record.recommendation_snapshot = snapshot
    record.notes = payload.notes
    record.recorded_by_id = user.id
    record.recorded_at = now
    record.processed_at = None
    db.flush()
    log_audit(
        db,
        user.id,
        "listing.redirected",
        "food_listing",
        listing.id,
        {"pathway": payload.pathway.value, "quantity_kg": listing.quantity_kg, "decision": decision["decision"]},
    )
    db.commit()
    db.refresh(record)
    return processing_out(record)


@router.post("/{listing_id}/report", status_code=status.HTTP_201_CREATED)
def report_listing(listing_id: int, payload: ReportCreate, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    listing = _load_listing(db, listing_id)
    if listing is None:
        raise HTTPException(status_code=404, detail="Listing not found")
    if user.organization_id is not None and user.organization_id == listing.organization_id:
        raise HTTPException(status_code=400, detail="You cannot report your own organization's listing")
    duplicate = (
        db.query(ListingReport)
        .filter(
            ListingReport.listing_id == listing.id,
            ListingReport.reporter_user_id == user.id,
            ListingReport.status == ReportStatus.open,
        )
        .first()
    )
    if duplicate:
        raise HTTPException(status_code=409, detail="You already have an open report for this listing")
    report = ListingReport(listing_id=listing.id, reporter_user_id=user.id, reason=payload.reason.strip(), details=(payload.details or "").strip() or None, status=ReportStatus.open)
    db.add(report)
    db.flush()
    notify_admins(
        db,
        NotificationType.moderation,
        "New listing report",
        f"{user.full_name} reported '{listing.title}' for: {payload.reason}.",
        "/admin?tab=reports",
    )
    log_audit(db, user.id, "listing.reported", "food_listing", listing.id, {"report_id": report.id, "reason": payload.reason})
    db.commit()
    return {"id": report.id, "status": report.status.value, "message": "Report submitted. A platform administrator will review it."}


@router.post("/{listing_id}/requests", response_model=RequestOut, status_code=status.HTTP_201_CREATED)
def create_request(listing_id: int, payload: RequestCreate, user: User = Depends(require_roles(UserRole.recipient)), db: Session = Depends(get_db)):
    expire_overdue_listings(db)
    listing = _load_listing(db, listing_id)
    if listing is None:
        raise HTTPException(status_code=404, detail="Listing not found")
    org = (
        db.query(Organization)
        .options(joinedload(Organization.recipient_profile))
        .filter(Organization.id == user.organization_id)
        .first()
    )
    if org is None or org.recipient_profile is None:
        raise HTTPException(status_code=400, detail="Your organization profile is incomplete")
    if org.verification_status != VerificationStatus.verified:
        raise HTTPException(status_code=403, detail="Your organization must be verified by an administrator before requesting donations.")
    if listing.organization_id == org.id:
        raise HTTPException(status_code=400, detail="You cannot request your own organization's listing")
    if listing.status != ListingStatus.available or listing.safe_deadline <= utcnow():
        raise HTTPException(status_code=409, detail="This listing is no longer available")
    profile: RecipientProfile = org.recipient_profile
    accepted = list(profile.accepted_categories or [])
    if listing.category.value not in accepted and "all" not in accepted:
        raise HTTPException(status_code=422, detail=f"Your organization does not accept {listing.category.value} items")
    if (listing.requires_refrigeration or listing.storage_type.value == "frozen") and not profile.has_refrigeration:
        raise HTTPException(status_code=422, detail="This listing requires cold storage, which your organization profile says you do not have")
    if payload.quantity_kg > listing.quantity_kg + 1e-6:
        raise HTTPException(status_code=422, detail=f"Requested quantity exceeds the available {listing.quantity_kg:g} kg")
    capacity = available_capacity_kg(db, profile, exclude_listing_id=listing.id)
    if payload.quantity_kg > capacity + 1e-6:
        raise HTTPException(status_code=422, detail=f"Requested quantity exceeds your available storage capacity of {capacity:.1f} kg")
    duplicate = (
        db.query(DonationRequest)
        .filter(
            DonationRequest.listing_id == listing.id,
            DonationRequest.recipient_organization_id == org.id,
            DonationRequest.status.in_([RequestStatus.pending, RequestStatus.approved]),
        )
        .first()
    )
    if duplicate:
        raise HTTPException(status_code=409, detail="Your organization already has an active request for this listing")

    req = DonationRequest(
        listing_id=listing.id,
        recipient_organization_id=org.id,
        requested_by_id=user.id,
        quantity_kg=payload.quantity_kg,
        message=(payload.message or "").strip() or None,
        status=RequestStatus.pending,
    )
    db.add(req)
    compute_matches(db, listing, persist=True)
    db.flush()
    notify_org(
        db,
        listing.organization_id,
        NotificationType.request,
        "New donation request",
        f"{org.name} requested {payload.quantity_kg:g} kg of '{listing.title}'.",
        f"/listings/{listing.id}",
    )
    log_audit(db, user.id, "request.created", "donation_request", req.id, {"listing_id": listing.id, "quantity_kg": payload.quantity_kg})
    db.commit()
    loaded = (
        db.query(DonationRequest)
        .options(
            joinedload(DonationRequest.listing).joinedload(FoodListing.organization),
            joinedload(DonationRequest.recipient_organization),
            joinedload(DonationRequest.requested_by),
        )
        .filter(DonationRequest.id == req.id)
        .first()
    )
    return request_out(loaded)
