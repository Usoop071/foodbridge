from __future__ import annotations

import math

# Documented fallback assumptions for Kathmandu Valley when OSRM is unavailable.
ROAD_FACTOR = 1.35
AVERAGE_SPEED_KMH = 18.0
SERVICE_MINUTES_PER_STOP = 4.0


def haversine_km(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    radius = 6371.0088
    phi1, phi2 = math.radians(lat1), math.radians(lat2)
    dphi = math.radians(lat2 - lat1)
    dlambda = math.radians(lon2 - lon1)
    a = math.sin(dphi / 2) ** 2 + math.cos(phi1) * math.cos(phi2) * math.sin(dlambda / 2) ** 2
    return 2 * radius * math.asin(min(1.0, math.sqrt(a)))


def estimate_road_km(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    return haversine_km(lat1, lon1, lat2, lon2) * ROAD_FACTOR


def estimate_minutes(distance_km: float) -> float:
    return (distance_km / AVERAGE_SPEED_KMH) * 60.0
