from __future__ import annotations

import itertools
from datetime import timedelta

import httpx
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.security import utcnow
from app.models import (
    AssignmentStatus,
    CollectionAssignment,
    DonationRequest,
    FoodListing,
    ListingStatus,
    RequestStatus,
    RoutePlan,
    RoutePlanStatus,
    User,
)
from app.services.geo import AVERAGE_SPEED_KMH, ROAD_FACTOR, SERVICE_MINUTES_PER_STOP, estimate_road_km, estimate_minutes, haversine_km

TERMINAL_ASSIGNMENT_STATES = {
    AssignmentStatus.completed,
    AssignmentStatus.cancelled,
}


def _pickup_pair(db: Session, assignment: CollectionAssignment) -> dict:
    listing = assignment.listing
    request = (
        db.query(DonationRequest)
        .filter(DonationRequest.listing_id == listing.id, DonationRequest.status == RequestStatus.approved)
        .order_by(DonationRequest.approved_at.desc())
        .first()
    )
    recipient_org = request.recipient_organization if request else None
    return {
        "assignment_id": assignment.id,
        "listing": listing,
        "recipient_org": recipient_org,
    }


def _simulate_order(pairs: list[dict], order: tuple[int, ...], profile, start_time):
    """Return (objective, total_km, arrivals, lateness_minutes). Lower objective is better."""
    lat, lng = profile.base_latitude, profile.base_longitude
    now = start_time
    total_km = 0.0
    lateness_minutes = 0.0
    arrivals: list[dict] = []
    for index in order:
        pair = pairs[index]
        listing = pair["listing"]
        km = estimate_road_km(lat, lng, listing.latitude, listing.longitude)
        minutes = estimate_minutes(km) + SERVICE_MINUTES_PER_STOP
        now = now + timedelta(minutes=minutes)
        total_km += km
        late = max(0.0, (now - listing.safe_deadline).total_seconds() / 60.0)
        lateness_minutes += late
        arrivals.append({"listing_id": listing.id, "pickup_at": now, "late_minutes": late})
        recipient = pair["recipient_org"]
        if recipient is not None:
            km2 = estimate_road_km(listing.latitude, listing.longitude, recipient.latitude, recipient.longitude)
            now = now + timedelta(minutes=estimate_minutes(km2) + SERVICE_MINUTES_PER_STOP)
            total_km += km2
            lat = recipient.latitude
            lng = recipient.longitude
        else:
            lat, lng = listing.latitude, listing.longitude
    # 25 km-equivalent penalty per hour late keeps deadlines meaningful relative to distance.
    objective = total_km + (lateness_minutes / 60.0) * 25.0
    return objective, total_km, arrivals, lateness_minutes


def _choose_order(pairs: list[dict], profile, start_time) -> tuple[list[int], float, list[dict], float]:
    count = len(pairs)
    if count <= 6:
        best = None
        for order in itertools.permutations(range(count)):
            result = _simulate_order(pairs, order, profile, start_time)
            if best is None or result[0] < best[0] - 1e-9:
                best = (result[0], list(order), result[1], result[2], result[3])
        assert best is not None
        return best[1], best[2], best[3], best[4]

    # Nearest-neighbour with deadline penalty for larger groups.
    remaining = set(range(count))
    order: list[int] = []
    lat, lng = profile.base_latitude, profile.base_longitude
    now = start_time
    total_km = 0.0
    late_total = 0.0
    while remaining:
        best_idx = None
        best_score = None
        for idx in remaining:
            listing = pairs[idx]["listing"]
            km = estimate_road_km(lat, lng, listing.latitude, listing.longitude)
            arrival = now + timedelta(minutes=estimate_minutes(km) + SERVICE_MINUTES_PER_STOP)
            slack_min = (listing.safe_deadline - arrival).total_seconds() / 60.0
            score = km + (max(0.0, -slack_min) / 60.0) * 25.0 + (0.0 if slack_min > 60 else 2.0)
            if best_score is None or score < best_score:
                best_score, best_idx = score, idx
        assert best_idx is not None
        listing = pairs[best_idx]["listing"]
        km = estimate_road_km(lat, lng, listing.latitude, listing.longitude)
        now = now + timedelta(minutes=estimate_minutes(km) + SERVICE_MINUTES_PER_STOP)
        total_km += km
        late_total += max(0.0, (now - listing.safe_deadline).total_seconds() / 60.0)
        order.append(best_idx)
        remaining.remove(best_idx)
        recipient = pairs[best_idx]["recipient_org"]
        if recipient is not None:
            km2 = estimate_road_km(listing.latitude, listing.longitude, recipient.latitude, recipient.longitude)
            now = now + timedelta(minutes=estimate_minutes(km2) + SERVICE_MINUTES_PER_STOP)
            total_km += km2
            lat, lng = recipient.latitude, recipient.longitude
        else:
            lat, lng = listing.latitude, listing.longitude
    _, _, arrivals, _ = _simulate_order(pairs, tuple(order), profile, start_time)
    return order, total_km, arrivals, late_total


def _call_osrm(coordinates: list[tuple[float, float]]) -> dict | None:
    settings = get_settings()
    if settings.routing_mode != "osrm":
        return None
    coord_string = ";".join(f"{lng:.6f},{lat:.6f}" for lat, lng in coordinates)
    url = f"{settings.osrm_base_url.rstrip('/')}/route/v1/driving/{coord_string}"
    try:
        with httpx.Client(timeout=settings.osrm_timeout_seconds) as client:
            response = client.get(url, params={"overview": "full", "geometries": "geojson", "steps": "false"})
            response.raise_for_status()
            payload = response.json()
        route = payload["routes"][0]
        geometry = [[lat, lng] for lng, lat in route["geometry"]["coordinates"]]
        return {"distance_km": route["distance"] / 1000.0, "duration_min": route["duration"] / 60.0, "geometry": geometry}
    except Exception:
        return None


def build_route(db: Session, volunteer: User, assignments: list[CollectionAssignment]) -> RoutePlan:
    """Sequence one vehicle's pickups (pickup + drop-off pairs) with exact search for <=6 pickups."""
    if not assignments:
        raise ValueError("No active assignments to route")
    profile = volunteer.volunteer_profile
    now = utcnow()
    pairs = [_pickup_pair(db, assignment) for assignment in assignments]
    order, _, arrivals, lateness = _choose_order(pairs, profile, now)
    arrival_map = {item["listing_id"]: item for item in arrivals}

    stops: list[dict] = []
    coordinates: list[tuple[float, float]] = [(profile.base_latitude, profile.base_longitude)]
    fallback_km = 0.0
    lat, lng = profile.base_latitude, profile.base_longitude
    stop_number = 1
    for idx in order:
        pair = pairs[idx]
        listing = pair["listing"]
        km = estimate_road_km(lat, lng, listing.latitude, listing.longitude)
        fallback_km += km
        urgent = listing.safe_deadline <= now + timedelta(hours=4)
        stops.append(
            {
                "order": stop_number,
                "kind": "pickup",
                "assignment_id": pair["assignment_id"],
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
                "urgent": bool(urgent),
                "estimated_arrival": arrival_map[listing.id]["pickup_at"].isoformat() + "Z",
                "estimated_late_minutes": round(arrival_map[listing.id]["late_minutes"], 1),
            }
        )
        coordinates.append((listing.latitude, listing.longitude))
        stop_number += 1
        lat, lng = listing.latitude, listing.longitude
        recipient = pair["recipient_org"]
        if recipient is not None:
            km2 = estimate_road_km(lat, lng, recipient.latitude, recipient.longitude)
            fallback_km += km2
            stops.append(
                {
                    "order": stop_number,
                    "kind": "dropoff",
                    "assignment_id": pair["assignment_id"],
                    "listing_id": listing.id,
                    "label": f"Deliver to · {recipient.name}",
                    "organization": recipient.name,
                    "address": recipient.address,
                    "area": recipient.area,
                    "latitude": recipient.latitude,
                    "longitude": recipient.longitude,
                    "deadline": None,
                    "quantity_kg": listing.quantity_kg,
                    "category": listing.category.value,
                    "urgent": False,
                }
            )
            coordinates.append((recipient.latitude, recipient.longitude))
            stop_number += 1
            lat, lng = recipient.latitude, recipient.longitude

    fallback_km = round(fallback_km, 2)
    fallback_minutes = round(fallback_km / AVERAGE_SPEED_KMH * 60.0 + len(stops) * SERVICE_MINUTES_PER_STOP, 1)
    osrm = _call_osrm(coordinates)
    if osrm and osrm["distance_km"] > 0:
        distance_km, duration_min, geometry, source = round(osrm["distance_km"], 2), round(osrm["duration_min"], 1), osrm["geometry"], "osrm"
    else:
        distance_km, duration_min, geometry, source = fallback_km, fallback_minutes, [[a, b] for a, b in coordinates], "fallback"
    geometry = [[round(lat, 6), round(lng, 6)] for lat, lng in geometry]

    urgent_any = any(stop["urgent"] for stop in stops)
    notes = (
        f"Single-vehicle route across {len(assignments)} pickup(s). "
        + ("Urgent collection prioritized. " if urgent_any else "")
        + (
            "Distances and travel time are estimated from great-circle distance × 1.35 road factor at an assumed 18 km/h; live traffic is not used."
            if source == "fallback"
            else "Distances and travel time from OSRM (no live traffic)."
        )
        + (" Some stops may miss their safe deadline in the estimated schedule — consider another volunteer or earlier departure." if lateness > 1 else "")
    )

    old_plans = (
        db.query(RoutePlan)
        .filter(RoutePlan.volunteer_id == volunteer.id, RoutePlan.status == RoutePlanStatus.active)
        .all()
    )
    for plan in old_plans:
        plan.status = RoutePlanStatus.superseded

    new_plan = RoutePlan(
        volunteer_id=volunteer.id,
        status=RoutePlanStatus.active,
        stops=stops,
        geometry=geometry,
        distance_km=distance_km,
        duration_min=duration_min,
        source=source,
        urgent=urgent_any,
        notes=notes,
        created_at=now,
        updated_at=now,
    )
    db.add(new_plan)
    db.flush()
    for assignment in assignments:
        assignment.route_plan_id = new_plan.id
        assignment.distance_km = round(distance_km / max(1, len(assignments)), 2)
    db.flush()
    return new_plan


def active_assignments_for_volunteer(db: Session, volunteer_id: int, include: CollectionAssignment | None = None) -> list[CollectionAssignment]:
    rows = (
        db.query(CollectionAssignment)
        .join(FoodListing, FoodListing.id == CollectionAssignment.listing_id)
        .filter(
            CollectionAssignment.volunteer_id == volunteer_id,
            CollectionAssignment.status.in_([AssignmentStatus.assigned, AssignmentStatus.accepted]),
            FoodListing.status == ListingStatus.assigned,
        )
        .order_by(CollectionAssignment.assigned_at.asc())
        .all()
    )
    if include is not None and all(row.id != include.id for row in rows):
        rows.append(include)
    return rows


def sync_route_status(db: Session, plan_id: int | None):
    if plan_id is None:
        return
    plan = db.get(RoutePlan, plan_id)
    if plan is None or plan.status != RoutePlanStatus.active:
        return
    statuses = [a.status for a in plan.assignments]
    if statuses and all(status in TERMINAL_ASSIGNMENT_STATES for status in statuses):
        plan.status = RoutePlanStatus.completed
        plan.updated_at = utcnow()
