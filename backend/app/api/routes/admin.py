from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import func, or_
from sqlalchemy.orm import Session, joinedload

from app.api.deps import require_roles
from app.core.security import utcnow
from app.db.session import get_db
from app.models import (
    AuditLog,
    CollectionAssignment,
    DonationRequest,
    FoodListing,
    ListingReport,
    ListingStatus,
    NotificationType,
    Organization,
    ReportStatus,
    RequestStatus,
    RoutePlan,
    RoutePlanStatus,
    User,
    UserRole,
    VerificationStatus,
)
from app.schemas.admin import (
    AdminOverviewOut,
    AuditOut,
    OrgVerifyIn,
    ReportOut,
    ReportResolveIn,
    UserStatusIn,
)
from app.schemas.auth import OrganizationOut, UserOut
from app.schemas.listing import ListingOut
from app.services.audit import log_audit, notify_org, notify_user
from app.services.serializers import listing_brief, listing_out, org_full, user_out
from app.services.workflow import expire_overdue_listings, withdraw_listing

router = APIRouter(prefix="/admin", tags=["administration"])

TERMINAL_OR_UNWITHDRAWABLE = {
    ListingStatus.collected,
    ListingStatus.delivered,
    ListingStatus.completed,
    ListingStatus.expired,
    ListingStatus.withdrawn,
    ListingStatus.redirected,
}


@router.get("/overview", response_model=AdminOverviewOut)
def admin_overview(admin: User = Depends(require_roles(UserRole.admin)), db: Session = Depends(get_db)):
    expire_overdue_listings(db)
    users_by_role = {role.value: 0 for role in UserRole}
    for role, count in db.query(User.role, func.count(User.id)).group_by(User.role).all():
        users_by_role[role.value] = int(count)
    orgs_by_status = {status.value: 0 for status in VerificationStatus}
    for status_value, count in db.query(Organization.verification_status, func.count(Organization.id)).group_by(Organization.verification_status).all():
        orgs_by_status[status_value.value] = int(count)
    listings_by_status = {status.value: 0 for status in ListingStatus}
    for status_value, count in db.query(FoodListing.status, func.count(FoodListing.id)).group_by(FoodListing.status).all():
        listings_by_status[status_value.value] = int(count)

    completed = db.query(FoodListing).filter(FoodListing.status == ListingStatus.completed).all()
    recent = db.query(AuditLog).options(joinedload(AuditLog.actor)).order_by(AuditLog.created_at.desc()).limit(12).all()
    audits = []
    for row in recent:
        item = AuditOut.model_validate(row)
        item.actor_name = row.actor.full_name if row.actor else "System"
        audits.append(item)
    return AdminOverviewOut(
        users_by_role=users_by_role,
        organizations_by_status=orgs_by_status,
        listings_by_status=listings_by_status,
        open_reports=int(db.query(func.count(ListingReport.id)).filter(ListingReport.status == ReportStatus.open).scalar() or 0),
        active_listings=int(
            db.query(func.count(FoodListing.id))
            .filter(FoodListing.status.in_([ListingStatus.available, ListingStatus.reserved, ListingStatus.assigned]))
            .scalar()
            or 0
        ),
        pending_requests=int(db.query(func.count(DonationRequest.id)).filter(DonationRequest.status == RequestStatus.pending).scalar() or 0),
        active_routes=int(db.query(func.count(RoutePlan.id)).filter(RoutePlan.status == RoutePlanStatus.active).scalar() or 0),
        completed_kg=round(sum(l.quantity_kg for l in completed), 1),
        completed_donations=len(completed),
        pending_verifications=orgs_by_status[VerificationStatus.pending.value],
        recent_audit=audits,
    )


@router.get("/organizations", response_model=list[OrganizationOut])
def admin_organizations(
    status_filter: str | None = Query(default=None, alias="status"),
    search: str | None = Query(default=None, max_length=100),
    admin: User = Depends(require_roles(UserRole.admin)),
    db: Session = Depends(get_db),
):
    query = db.query(Organization).options(joinedload(Organization.donor_profile), joinedload(Organization.recipient_profile))
    if status_filter:
        query = query.filter(Organization.verification_status == status_filter)
    if search:
        like = f"%{search.strip()}%"
        query = query.filter(or_(Organization.name.ilike(like), Organization.area.ilike(like), Organization.contact_email.ilike(like)))
    orgs = query.order_by(Organization.verification_status.asc(), Organization.created_at.desc()).limit(300).all()
    return [org_full(org) for org in orgs]


@router.post("/organizations/{org_id}/verify", response_model=OrganizationOut)
def verify_organization(org_id: int, payload: OrgVerifyIn, admin: User = Depends(require_roles(UserRole.admin)), db: Session = Depends(get_db)):
    org = (
        db.query(Organization)
        .options(joinedload(Organization.donor_profile), joinedload(Organization.recipient_profile))
        .filter(Organization.id == org_id)
        .first()
    )
    if org is None:
        raise HTTPException(status_code=404, detail="Organization not found")
    if org.verification_status == payload.status and payload.status == VerificationStatus.verified:
        raise HTTPException(status_code=409, detail="Organization is already verified")
    previous = org.verification_status.value
    org.verification_status = payload.status
    org.verification_note = (payload.note or "").strip() or None
    label = payload.status.value
    notify_org(
        db,
        org.id,
        NotificationType.moderation,
        f"Organization verification: {label}",
        f"{org.name} is now marked {label}."
        + (f" Administrator note: {payload.note}" if payload.note else "")
        + (" You can now publish and request donations." if payload.status == VerificationStatus.verified else " Contact the platform team if you believe this is a mistake."),
        "/settings",
    )
    log_audit(db, admin.id, "organization.verification_updated", "organization", org.id, {"previous": previous, "status": payload.status.value, "note": payload.note})
    db.commit()
    db.refresh(org)
    return org_full(org)


@router.get("/users", response_model=list[UserOut])
def admin_users(
    role: str | None = Query(default=None),
    search: str | None = Query(default=None, max_length=100),
    admin: User = Depends(require_roles(UserRole.admin)),
    db: Session = Depends(get_db),
):
    query = db.query(User).options(joinedload(User.organization), joinedload(User.volunteer_profile))
    if role:
        query = query.filter(User.role == role)
    if search:
        like = f"%{search.strip()}%"
        query = query.filter(or_(User.full_name.ilike(like), User.email.ilike(like)))
    users = query.order_by(User.created_at.desc()).limit(400).all()
    return [user_out(user) for user in users]


@router.patch("/users/{user_id}/status", response_model=UserOut)
def set_user_status(user_id: int, payload: UserStatusIn, admin: User = Depends(require_roles(UserRole.admin)), db: Session = Depends(get_db)):
    target = (
        db.query(User)
        .options(joinedload(User.organization), joinedload(User.volunteer_profile))
        .filter(User.id == user_id)
        .first()
    )
    if target is None:
        raise HTTPException(status_code=404, detail="User not found")
    if target.id == admin.id and not payload.is_active:
        raise HTTPException(status_code=400, detail="You cannot deactivate your own administrator account")
    target.is_active = payload.is_active
    notify_user(
        db,
        target.id,
        NotificationType.moderation,
        "Account reactivated" if payload.is_active else "Account deactivated",
        "A platform administrator reactivated your account." if payload.is_active else "A platform administrator deactivated your account. Contact the platform team for details.",
        "/settings",
    )
    log_audit(db, admin.id, "user.status_updated", "user", target.id, {"is_active": payload.is_active})
    db.commit()
    return user_out(target)


@router.get("/listings", response_model=list[ListingOut])
def admin_listings(
    status_filter: str | None = Query(default=None, alias="status"),
    search: str | None = Query(default=None, max_length=100),
    admin: User = Depends(require_roles(UserRole.admin)),
    db: Session = Depends(get_db),
):
    expire_overdue_listings(db)
    query = db.query(FoodListing).options(joinedload(FoodListing.organization))
    if status_filter:
        query = query.filter(FoodListing.status == status_filter)
    if search:
        like = f"%{search.strip()}%"
        query = query.filter(or_(FoodListing.title.ilike(like), FoodListing.pickup_area.ilike(like)))
    listings = query.order_by(FoodListing.created_at.desc()).limit(400).all()
    report_counts = dict(
        db.query(ListingReport.listing_id, func.count(ListingReport.id))
        .filter(ListingReport.status == ReportStatus.open)
        .group_by(ListingReport.listing_id)
        .all()
    )
    result = []
    for listing in listings:
        out = listing_out(listing, admin)
        out.open_reports = int(report_counts.get(listing.id, 0))
        result.append(out)
    return result


@router.post("/listings/{listing_id}/withdraw", response_model=ListingOut)
def admin_withdraw_listing(listing_id: int, admin: User = Depends(require_roles(UserRole.admin)), db: Session = Depends(get_db)):
    listing = db.query(FoodListing).options(joinedload(FoodListing.organization)).filter(FoodListing.id == listing_id).first()
    if listing is None:
        raise HTTPException(status_code=404, detail="Listing not found")
    if listing.status in TERMINAL_OR_UNWITHDRAWABLE:
        raise HTTPException(status_code=409, detail=f"A {listing.status.value} listing cannot be withdrawn by moderation")
    withdraw_listing(db, listing, admin.id, "Withdrawn by administrator moderation", by_admin=True)
    db.commit()
    db.refresh(listing)
    return listing_out(listing, admin)


def _report_out(db: Session, report_id: int) -> ReportOut:
    report = (
        db.query(ListingReport)
        .options(
            joinedload(ListingReport.listing).joinedload(FoodListing.organization),
            joinedload(ListingReport.reporter),
            joinedload(ListingReport.resolved_by),
        )
        .filter(ListingReport.id == report_id)
        .first()
    )
    out = ReportOut.model_validate(report)
    out.listing = listing_brief(report.listing)
    out.reporter_name = report.reporter.full_name if report.reporter else None
    out.resolved_by_name = report.resolved_by.full_name if report.resolved_by else None
    return out


@router.get("/reports", response_model=list[ReportOut])
def admin_reports(
    status_filter: str | None = Query(default=None, alias="status"),
    admin: User = Depends(require_roles(UserRole.admin)),
    db: Session = Depends(get_db),
):
    query = db.query(ListingReport).options(
        joinedload(ListingReport.listing).joinedload(FoodListing.organization),
        joinedload(ListingReport.reporter),
        joinedload(ListingReport.resolved_by),
    )
    if status_filter:
        query = query.filter(ListingReport.status == status_filter)
    rows = query.order_by(ListingReport.created_at.desc()).limit(300).all()
    result = []
    for report in rows:
        out = ReportOut.model_validate(report)
        out.listing = listing_brief(report.listing)
        out.reporter_name = report.reporter.full_name if report.reporter else None
        out.resolved_by_name = report.resolved_by.full_name if report.resolved_by else None
        result.append(out)
    return result


@router.post("/reports/{report_id}/resolve", response_model=ReportOut)
def resolve_report(report_id: int, payload: ReportResolveIn, admin: User = Depends(require_roles(UserRole.admin)), db: Session = Depends(get_db)):
    report = (
        db.query(ListingReport)
        .options(joinedload(ListingReport.listing).joinedload(FoodListing.organization))
        .filter(ListingReport.id == report_id)
        .first()
    )
    if report is None:
        raise HTTPException(status_code=404, detail="Report not found")
    if report.status != ReportStatus.open:
        raise HTTPException(status_code=409, detail="This report has already been closed")
    if payload.withdraw_listing:
        if payload.action == "dismiss":
            raise HTTPException(status_code=422, detail="A dismissed report cannot withdraw the listing")
        if report.listing.status in TERMINAL_OR_UNWITHDRAWABLE:
            raise HTTPException(status_code=409, detail=f"The listing is {report.listing.status.value} and cannot be withdrawn")
        withdraw_listing(db, report.listing, admin.id, f"Moderation report #{report.id}: {payload.resolution_note or report.reason}", by_admin=True)

    report.status = ReportStatus.resolved if payload.action == "resolve" else ReportStatus.dismissed
    report.resolution_note = (payload.resolution_note or "").strip() or None
    report.resolved_by_id = admin.id
    report.resolved_at = utcnow()
    if report.reporter_user_id:
        notify_user(
            db,
            report.reporter_user_id,
            NotificationType.moderation,
            "Report reviewed",
            f"Your report on '{report.listing.title}' was {report.status.value}."
            + (" The listing was withdrawn." if payload.withdraw_listing else "")
            + (f" Note: {payload.resolution_note}" if payload.resolution_note else ""),
            f"/listings/{report.listing_id}",
        )
    log_audit(
        db,
        admin.id,
        "report.resolved" if payload.action == "resolve" else "report.dismissed",
        "listing_report",
        report.id,
        {"listing_id": report.listing_id, "withdraw_listing": payload.withdraw_listing, "note": payload.resolution_note},
    )
    db.commit()
    return _report_out(db, report.id)


@router.get("/audit-logs", response_model=list[AuditOut])
def admin_audit_logs(
    limit: int = Query(default=100, ge=1, le=300),
    admin: User = Depends(require_roles(UserRole.admin)),
    db: Session = Depends(get_db),
):
    rows = db.query(AuditLog).options(joinedload(AuditLog.actor)).order_by(AuditLog.created_at.desc()).limit(limit).all()
    result = []
    for row in rows:
        out = AuditOut.model_validate(row)
        out.actor_name = row.actor.full_name if row.actor else "System"
        result.append(out)
    return result
