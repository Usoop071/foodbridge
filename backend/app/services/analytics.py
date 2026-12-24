from __future__ import annotations

from collections import defaultdict
from datetime import datetime, time, timedelta

from sqlalchemy import func
from sqlalchemy.orm import Session

from app.core.security import utcnow
from app.models import (
    AssignmentStatus,
    CollectionAssignment,
    DeliveryRecord,
    DonationRequest,
    FoodCategory,
    FoodListing,
    ListingStatus,
    Organization,
    RequestStatus,
    RoutePlan,
    RoutePlanStatus,
    User,
    UserRole,
    WasteProcessingRecord,
)

RESOLVED_NON_RESCUE = {ListingStatus.expired, ListingStatus.redirected}


def _sum(values) -> float:
    return round(float(sum(values or [])), 1)


def _day_key(value: datetime | None) -> str | None:
    return value.date().isoformat() if value else None


def build_analytics(db: Session, user: User, days: int = 30) -> dict:
    days = max(1, min(365, days))
    now = utcnow()
    start = now - timedelta(days=days)
    days_axis = [(now - timedelta(days=offset)).date() for offset in range(days - 1, -1, -1)]
    role = user.role
    org_id = user.organization_id
    perspective = "platform"
    if role == UserRole.donor:
        perspective = "donor"
    elif role == UserRole.recipient:
        perspective = "recipient"
    elif role == UserRole.volunteer:
        perspective = "volunteer"

    category_rows: dict[str, dict[str, float]] = defaultdict(lambda: {"listed_kg": 0.0, "distributed_kg": 0.0, "redirected_kg": 0.0})
    trend_rows: dict[str, dict[str, float]] = {d.isoformat(): {"listed_kg": 0.0, "distributed_kg": 0.0, "redirected_kg": 0.0} for d in days_axis}
    includes_demo = False
    status_breakdown = []
    top_recipients = []

    def add_category(cat, key, value):
        category_rows[cat][key] += float(value or 0)

    def add_trend(day: str | None, key: str, value: float):
        if day in trend_rows:
            trend_rows[day][key] += float(value or 0)

    if role in (UserRole.admin, UserRole.donor):
        listings_query = db.query(FoodListing)
        if role == UserRole.donor:
            listings_query = listings_query.filter(FoodListing.organization_id == org_id)
        listings = listings_query.all()
        scope_ids = {listing.id for listing in listings}
        includes_demo = any(listing.is_demo for listing in listings)

        # --- Listing events within the selected window ---
        listed = [l for l in listings if start <= l.created_at <= now]
        listed_kg = _sum(l.quantity_kg for l in listed)
        for l in listed:
            add_category(l.category.value, "listed_kg", l.quantity_kg)
            add_trend(_day_key(l.created_at), "listed_kg", l.quantity_kg)

        # --- Requests ---
        req_query = db.query(DonationRequest).filter(DonationRequest.created_at >= start, DonationRequest.created_at <= now)
        if role == UserRole.donor:
            req_query = req_query.filter(DonationRequest.listing_id.in_(scope_ids or {-1}))
        reqs = req_query.all()
        requested_kg = _sum(r.quantity_kg for r in reqs if r.status in (RequestStatus.pending, RequestStatus.approved, RequestStatus.completed))
        approved_reqs = [r for r in reqs if r.approved_at is not None]
        matching_hours = [((r.approved_at - r.created_at).total_seconds() / 3600.0) for r in approved_reqs]
        avg_match_hours = round(sum(matching_hours) / len(matching_hours), 2) if matching_hours else None

        # --- Assignments / collections ---
        assign_query = (
            db.query(CollectionAssignment)
            .join(FoodListing, FoodListing.id == CollectionAssignment.listing_id)
            .filter(FoodListing.id.in_(scope_ids or {-1}))
        )
        assignments = assign_query.all()
        picked = [
            a
            for a in assignments
            if a.picked_up_at is not None
            and start <= a.picked_up_at <= now
            and a.status in (AssignmentStatus.picked_up, AssignmentStatus.delivered, AssignmentStatus.completed)
        ]
        collected_kg = _sum(a.listing.quantity_kg for a in picked)
        completed_assignments = [
            a
            for a in assignments
            if a.status == AssignmentStatus.completed
            and a.completed_at is not None
            and start <= a.completed_at <= now
        ]
        completed_listing_ids = {a.listing_id for a in completed_assignments}
        completed_listings = [l for l in listings if l.id in completed_listing_ids]
        distributed_kg = _sum(l.quantity_kg for l in completed_listings)
        for l in completed_listings:
            add_category(l.category.value, "distributed_kg", l.quantity_kg)
            record = l.assignments[0].delivery_record if l.assignments else None
            add_trend(_day_key(record.received_at if record else l.completed_at), "distributed_kg", l.quantity_kg)
        distance_km = _sum(a.distance_km for a in completed_assignments)

        # --- Waste / expiry ---
        waste_query = db.query(WasteProcessingRecord).filter(
            WasteProcessingRecord.recorded_at >= start, WasteProcessingRecord.recorded_at <= now
        )
        if role == UserRole.donor:
            waste_query = waste_query.filter(WasteProcessingRecord.listing_id.in_(scope_ids or {-1}))
        waste_records = waste_query.all()
        redirected_kg = _sum(w.quantity_kg for w in waste_records)
        for w in waste_records:
            category = w.listing.category.value if w.listing else "other"
            add_category(category, "redirected_kg", w.quantity_kg)
            add_trend(_day_key(w.recorded_at), "redirected_kg", w.quantity_kg)

        expired_listings = [
            l for l in listings if l.status == ListingStatus.expired and l.closed_at is not None and start <= l.closed_at <= now
        ]
        expired_kg = _sum(l.quantity_kg for l in expired_listings)
        withdrawn = [l for l in listings if l.status == ListingStatus.withdrawn and l.closed_at and start <= l.closed_at <= now]
        withdrawn_kg = _sum(l.quantity_kg for l in withdrawn)

        completed_count = len(completed_listings)
        expired_count = len(expired_listings)
        redirected_count = len(waste_records)
        resolved = completed_count + expired_count + redirected_count
        success_rate = round((completed_count / resolved) * 100.0, 1) if resolved else None

        status_counts: dict[str, list[float]] = defaultdict(lambda: [0, 0.0])
        for l in listings:
            status_counts[l.status.value][0] += 1
            status_counts[l.status.value][1] += l.quantity_kg
        status_breakdown = [
            {"status": key, "count": int(val[0]), "quantity_kg": round(val[1], 1)}
            for key, val in sorted(status_counts.items())
        ]

        if completed_assignments:
            req_by_listing = {r.listing_id: r for r in db.query(DonationRequest).filter(DonationRequest.status == RequestStatus.completed).all()}
        else:
            req_by_listing = {}
        recipient_totals: dict[int, dict] = {}
        for a in completed_assignments:
            req = req_by_listing.get(a.listing_id)
            if not req:
                continue
            entry = recipient_totals.setdefault(req.recipient_organization_id, {"name": req.recipient_organization.name, "quantity_kg": 0.0, "deliveries": 0})
            entry["quantity_kg"] += a.listing.quantity_kg
            entry["deliveries"] += 1
        top_recipients = sorted(recipient_totals.values(), key=lambda item: -item["quantity_kg"])[:5]
        for item in top_recipients:
            item["quantity_kg"] = round(item["quantity_kg"], 1)

        perf_assignments = [
            a for a in assignments if a.status in (AssignmentStatus.delivered, AssignmentStatus.completed) and a.delivered_at and start <= a.delivered_at <= now
        ]
        perf_q = (
            db.query(RoutePlan)
            .filter(RoutePlan.status == RoutePlanStatus.active)
        )
        if role == UserRole.donor:
            perf_q = perf_q.join(CollectionAssignment).join(FoodListing).filter(FoodListing.organization_id == org_id)
        active_routes = perf_q.distinct().count()
        urgent_pending = sum(
            1
            for l in listings
            if l.status in (ListingStatus.reserved, ListingStatus.assigned) and now <= l.safe_deadline <= now + timedelta(hours=4)
        )

        metrics = {
            "listed_kg": listed_kg,
            "requested_kg": requested_kg,
            "collected_kg": collected_kg,
            "distributed_kg": distributed_kg,
            "redirected_kg": redirected_kg,
            "expired_kg": expired_kg,
            "withdrawn_kg": withdrawn_kg,
            "collection_distance_km": distance_km,
            "successful_deliveries": completed_count,
            "completed_donations": completed_count,
            "expired_donations": expired_count,
            "redirected_donations": redirected_count,
            "active_listings": sum(1 for l in listings if l.status in (ListingStatus.available, ListingStatus.reserved, ListingStatus.assigned)),
            "total_listings": len(listings),
            "success_rate": success_rate,
            "avg_match_hours": avg_match_hours,
            "requests_total": len(reqs),
            "requests_pending": sum(1 for r in reqs if r.status == RequestStatus.pending),
        }
        perf_source = perf_assignments
        perf_active_routes = active_routes
        perf_urgent = urgent_pending

    elif role == UserRole.recipient:
        reqs = (
            db.query(DonationRequest)
            .filter(DonationRequest.recipient_organization_id == org_id, DonationRequest.created_at >= start, DonationRequest.created_at <= now)
            .all()
        )
        approved_reqs = [r for r in reqs if r.status in (RequestStatus.approved, RequestStatus.completed)]
        requested_kg = _sum(r.quantity_kg for r in approved_reqs)
        for r in approved_reqs:
            add_trend(_day_key(r.approved_at or r.created_at), "listed_kg", r.quantity_kg)
            if r.status != RequestStatus.completed:
                add_category(r.listing.category.value, "distributed_kg", 0)
        # All requests for this recipient are loaded so receipts in the window are counted even if requested earlier.
        all_reqs = db.query(DonationRequest).filter(DonationRequest.recipient_organization_id == org_id).all()
        completed = [
            r for r in all_reqs if r.status == RequestStatus.completed and r.completed_at is not None and start <= r.completed_at <= now
        ]
        distributed_kg = _sum(r.quantity_kg for r in completed)
        for r in completed:
            actual = r.listing.quantity_kg
            add_category(r.listing.category.value, "distributed_kg", actual)
            add_trend(_day_key(r.completed_at), "distributed_kg", actual)
            includes_demo = includes_demo or r.listing.is_demo
        completed_ids = {r.listing_id for r in completed}
        assign_all = (
            db.query(CollectionAssignment)
            .join(DonationRequest, DonationRequest.listing_id == CollectionAssignment.listing_id)
            .filter(DonationRequest.recipient_organization_id == org_id, DonationRequest.status.in_([RequestStatus.approved, RequestStatus.completed]))
            .all()
        )
        picked = [
            a
            for a in assign_all
            if a.picked_up_at is not None
            and start <= a.picked_up_at <= now
            and a.status in (AssignmentStatus.picked_up, AssignmentStatus.delivered, AssignmentStatus.completed)
        ]
        collected_kg = _sum(a.listing.quantity_kg for a in picked)
        expired_reqs = [r for r in reqs if r.status == RequestStatus.expired]
        expired_kg = _sum(r.quantity_kg for r in expired_reqs)
        matching = [((r.approved_at - r.created_at).total_seconds() / 3600.0) for r in all_reqs if r.approved_at is not None]
        avg_match_hours = round(sum(matching) / len(matching), 2) if matching else None
        completed_count = len(completed)
        resolved = completed_count + len(expired_reqs)
        success_rate = round(completed_count / resolved * 100.0, 1) if resolved else None
        status_counts: dict[str, list[float]] = defaultdict(lambda: [0, 0.0])
        for r in all_reqs:
            status_counts[r.status.value][0] += 1
            status_counts[r.status.value][1] += r.quantity_kg
        status_breakdown = [
            {"status": key, "count": int(val[0]), "quantity_kg": round(val[1], 1)}
            for key, val in sorted(status_counts.items())
        ]
        completed_assignments = [
            a
            for a in assign_all
            if a.status == AssignmentStatus.completed and a.completed_at is not None and start <= a.completed_at <= now
        ]
        # Completed request assignments map cleanly to received listings.
        seen = set()
        completed_assignments = [a for a in completed_assignments if not (a.listing_id in seen or seen.add(a.listing_id))]
        completed_assignments = [a for a in completed_assignments if a.listing_id in completed_ids]
        perf_source = [
            a for a in assign_all if a.status in (AssignmentStatus.delivered, AssignmentStatus.completed) and a.delivered_at and start <= a.delivered_at <= now
        ]
        seen_perf = set()
        perf_source = [a for a in perf_source if not (a.listing_id in seen_perf or seen_perf.add(a.listing_id))]
        # De-duplicate by route plan so grouped runs are not double-counted.
        perf_active_routes = len({a.route_plan_id for a in assign_all if a.route_plan and a.route_plan.status == RoutePlanStatus.active})
        perf_urgent = sum(
            1 for r in all_reqs if r.status == RequestStatus.approved and now <= r.listing.safe_deadline <= now + timedelta(hours=4)
        )
        metrics = {
            "listed_kg": 0.0,
            "requested_kg": requested_kg,
            "collected_kg": collected_kg,
            "distributed_kg": distributed_kg,
            "redirected_kg": 0.0,
            "expired_kg": expired_kg,
            "withdrawn_kg": 0.0,
            "collection_distance_km": _sum(a.distance_km for a in completed_assignments),
            "successful_deliveries": completed_count,
            "completed_donations": completed_count,
            "expired_donations": len(expired_reqs),
            "redirected_donations": 0,
            "active_listings": sum(1 for r in all_reqs if r.status == RequestStatus.approved),
            "total_listings": len(all_reqs),
            "success_rate": success_rate,
            "avg_match_hours": avg_match_hours,
            "requests_total": len(reqs),
            "requests_pending": sum(1 for r in reqs if r.status == RequestStatus.pending),
        }

    else:  # volunteer
        assignments = (
            db.query(CollectionAssignment)
            .filter(CollectionAssignment.volunteer_id == user.id)
            .all()
        )
        picked = [
            a
            for a in assignments
            if a.picked_up_at is not None
            and start <= a.picked_up_at <= now
            and a.status in (AssignmentStatus.picked_up, AssignmentStatus.delivered, AssignmentStatus.completed)
        ]
        collected_kg = _sum(a.listing.quantity_kg for a in picked)
        for a in picked:
            add_trend(_day_key(a.picked_up_at), "listed_kg", a.listing.quantity_kg)
        completed_assignments = [
            a
            for a in assignments
            if a.status == AssignmentStatus.completed and a.completed_at is not None and start <= a.completed_at <= now
        ]
        completed_listing_ids = {a.listing_id for a in completed_assignments}
        seen = set()
        completed_assignments = [a for a in completed_assignments if not (a.listing_id in seen or seen.add(a.listing_id))]
        completed_listings = [a.listing for a in completed_assignments if a.listing_id in completed_listing_ids]
        distributed_kg = _sum(l.quantity_kg for l in completed_listings)
        for a in completed_assignments:
            add_category(a.listing.category.value, "distributed_kg", a.listing.quantity_kg)
            record = a.delivery_record
            add_trend(_day_key(record.received_at if record else a.completed_at), "distributed_kg", a.listing.quantity_kg)
            includes_demo = includes_demo or a.listing.is_demo
        expired_assignments = [a for a in assignments if a.status == AssignmentStatus.cancelled and a.cancelled_at and start <= a.cancelled_at <= now]
        expired_kg = _sum(a.listing.quantity_kg for a in expired_assignments)
        completed_count = len(completed_assignments)
        resolved = completed_count + len(expired_assignments)
        success_rate = round(completed_count / resolved * 100.0, 1) if resolved else None
        status_counts: dict[str, list[float]] = defaultdict(lambda: [0, 0.0])
        for a in assignments:
            status_counts[a.status.value][0] += 1
            status_counts[a.status.value][1] += a.listing.quantity_kg
        status_breakdown = [
            {"status": key, "count": int(val[0]), "quantity_kg": round(val[1], 1)}
            for key, val in sorted(status_counts.items())
        ]
        perf_source = [
            a for a in assignments if a.status in (AssignmentStatus.delivered, AssignmentStatus.completed) and a.delivered_at and start <= a.delivered_at <= now
        ]
        perf_active_routes = len({a.route_plan_id for a in assignments if a.route_plan and a.route_plan.status == RoutePlanStatus.active})
        perf_urgent = sum(
            1
            for a in assignments
            if a.status in (AssignmentStatus.assigned, AssignmentStatus.accepted) and now <= a.listing.safe_deadline <= now + timedelta(hours=4)
        )
        metrics = {
            "listed_kg": 0.0,
            "requested_kg": 0.0,
            "collected_kg": collected_kg,
            "distributed_kg": distributed_kg,
            "redirected_kg": 0.0,
            "expired_kg": expired_kg,
            "withdrawn_kg": 0.0,
            "collection_distance_km": _sum(a.distance_km for a in completed_assignments),
            "successful_deliveries": completed_count,
            "completed_donations": completed_count,
            "expired_donations": len(expired_assignments),
            "redirected_donations": 0,
            "active_listings": sum(1 for a in assignments if a.status in (AssignmentStatus.assigned, AssignmentStatus.accepted, AssignmentStatus.picked_up, AssignmentStatus.delivered)),
            "total_listings": len(assignments),
            "success_rate": success_rate,
            "avg_match_hours": None,
            "requests_total": 0,
            "requests_pending": 0,
        }

    # Collection performance
    durations = [
        (a.delivered_at - a.picked_up_at).total_seconds() / 60.0
        for a in perf_source
        if a.picked_up_at is not None and a.delivered_at is not None and a.delivered_at >= a.picked_up_at
    ]
    on_time = [a for a in perf_source if a.delivered_at is not None and a.delivered_at <= a.listing.safe_deadline]
    run_ids = {a.route_plan_id for a in perf_source if a.route_plan_id is not None}
    performance = {
        "runs_in_window": len(run_ids) if run_ids else (1 if perf_source else 0),
        "deliveries_in_window": len(perf_source),
        "avg_pickup_to_delivery_min": round(sum(durations) / len(durations), 1) if durations else None,
        "on_time_rate": round(len(on_time) / len(perf_source) * 100.0, 1) if perf_source else None,
        "on_time_deliveries": len(on_time),
        "active_routes": perf_active_routes,
        "urgent_pending": perf_urgent,
    }

    categories = [
        {"category": cat, **{k: round(v, 1) for k, v in vals.items()}}
        for cat, vals in sorted(category_rows.items())
        if any(v > 0 for v in vals.values())
    ]
    trends = [
        {"date": day, **{k: round(v, 2) for k, v in vals.items()}}
        for day, vals in sorted(trend_rows.items())
    ]

    return {
        "perspective": perspective,
        "range_days": days,
        "generated_at": now,
        "includes_demo_data": includes_demo,
        "metrics": metrics,
        "category_distribution": categories,
        "trends": trends,
        "collection_performance": performance,
        "top_recipients": top_recipients,
        "status_breakdown": status_breakdown,
        "formulas": {
            "listed_kg": "Sum of quantities on listings created in the window.",
            "requested_kg": "Sum of quantities on active or completed requests created in the window (donor/admin); approved and completed requests for recipients.",
            "collected_kg": "Listings with a confirmed pickup timestamp in the window.",
            "distributed_kg": "Only listings whose delivery was confirmed received by the recipient in the window. Listed food is never counted as rescued.",
            "redirected_kg": "Quantities recorded as sent to a waste-processing pathway in the window.",
            "expired_kg": "Listings/requests that passed their safe deadline in the window.",
            "success_rate": "Completed donations ÷ (completed + expired + redirected) for resolved outcomes in the window.",
            "avg_match_hours": "Mean hours from request creation to donor approval.",
            "collection_distance_km": "Planned route distance apportioned to completed collections (OSRM or documented fallback estimate).",
        },
        "category_labels": {c.value: c.value.replace("_", " ").title() for c in FoodCategory},
    }
