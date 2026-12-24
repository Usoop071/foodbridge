from __future__ import annotations

import math
from datetime import datetime, time, timedelta

import numpy as np
from sklearn.ensemble import RandomForestRegressor
from sqlalchemy.orm import Session

from app.core.security import utcnow
from app.models import DonorProfile, Organization, SurplusHistory, WastePrediction

MODEL_VERSION = "wastewise-v1"

CATEGORY_LABELS = {
    "bakery": "Bakery",
    "prepared": "Prepared meals",
    "produce": "Fresh produce",
    "dairy": "Dairy",
    "grains": "Grains & staples",
    "packaged": "Packaged goods",
    "other": "Other",
}

LEAD_HOURS = {"bakery": 16, "prepared": 10, "produce": 16, "dairy": 12, "grains": 24, "packaged": 24, "other": 16}
TIME_SENSITIVE = {"bakery", "prepared", "produce", "dairy"}


def _feature_row(history: list[float], target_date: datetime) -> list[float]:
    lag7 = history[-7]
    lag14 = history[-14]
    roll7 = float(np.mean(history[-7:]))
    dow = target_date.weekday()
    return [
        float(dow),
        1.0 if dow >= 5 else 0.0,
        math.sin(2 * math.pi * dow / 7),
        math.cos(2 * math.pi * dow / 7),
        lag7,
        lag14,
        roll7,
    ]


def _training_rows(rows: list[SurplusHistory]) -> tuple[list[list[float]], list[float]]:
    values = [float(r.unsold_kg) for r in rows]
    X: list[list[float]] = []
    y: list[float] = []
    for index in range(14, len(rows)):
        X.append(_feature_row(values[:index], rows[index].recorded_date))
        y.append(values[index])
    return X, y


def _confidence_label(confidence: float) -> str:
    if confidence >= 0.7:
        return "moderate-high"
    if confidence >= 0.45:
        return "moderate"
    return "low"


def _fit_predict(rows: list[SurplusHistory], target_date: datetime) -> dict:
    """Fit one model per organization/category on chronological history. Never overstates sparse data."""
    values = [float(r.unsold_kg) for r in rows]
    sample_size = len(rows)
    if sample_size == 0:
        return {}

    X, y = _training_rows(rows)
    if len(X) >= 10:
        model = RandomForestRegressor(
            n_estimators=120, max_depth=8, min_samples_leaf=2, random_state=42, n_jobs=1
        )
        model.fit(np.array(X), np.array(y))
        prediction = float(model.predict(np.array([_feature_row(values, target_date)]))[0])

        # Chronological holdout (last 20%) gives an honest, out-of-sample error estimate.
        holdout = max(3, int(len(X) * 0.2))
        split = len(X) - holdout
        eval_model = RandomForestRegressor(
            n_estimators=80, max_depth=8, min_samples_leaf=2, random_state=42, n_jobs=1
        )
        eval_model.fit(np.array(X[:split]), np.array(y[:split]))
        preds = eval_model.predict(np.array(X[split:]))
        actual = np.array(y[split:])
        mae = float(np.mean(np.abs(preds - actual)))
        mean_actual = float(np.mean(actual)) or 1.0
        # Confidence combines relative holdout error with the amount of history available.
        data_factor = min(1.0, math.sqrt(len(X) / 56.0))
        raw_confidence = max(0.0, 1.0 - mae / mean_actual) * data_factor
        confidence = round(max(0.05, min(0.9, raw_confidence)), 2)
        method = "random_forest"
    else:
        same_weekday = [float(r.unsold_kg) for r in rows if r.recorded_date.weekday() == target_date.weekday()]
        pool = same_weekday if len(same_weekday) >= 2 else values
        prediction = float(np.mean(pool)) if pool else 0.0
        data_factor = min(1.0, sample_size / 28.0)
        confidence = round(max(0.05, min(0.5, 0.15 + 0.35 * data_factor)), 2)
        method = "weekday_baseline"

    prediction = max(0.0, round(prediction, 1))

    # Trend: compare prediction with recent actuals on the same weekday (up to four weeks).
    target_weekday = target_date.weekday()
    recent_same = [float(r.unsold_kg) for r in rows[-28:] if r.recorded_date.weekday() == target_weekday]
    baseline = float(np.mean(recent_same)) if recent_same else float(np.mean(values[-7:]))
    trend_pct = round(((prediction - baseline) / baseline) * 100.0, 1) if baseline > 0 else 0.0

    return {
        "predicted_kg": prediction,
        "confidence": confidence,
        "method": method,
        "sample_size": sample_size,
        "trend_pct": trend_pct,
    }


def _recommendation(category: str, prediction: float, target_date: datetime) -> dict:
    now = utcnow()
    lead = LEAD_HOURS.get(category, 16)
    publish_by = datetime.combine(target_date.date(), time(8, 0)) - timedelta(hours=lead)
    urgent = publish_by <= now
    time_sensitive = category in TIME_SENSITIVE
    suggested = max(0.5, round(prediction / 0.5) * 0.5)
    if urgent:
        message = (
            f"Publish up to {suggested:g} kg for {CATEGORY_LABELS.get(category, category).lower()} as soon as possible — "
            f"the recommended lead window for {target_date:%A} has started."
        )
    else:
        message = (
            f"Publish up to {suggested:g} kg by {publish_by:%a %I:%M %p} so collection can be arranged before "
            f"{target_date:%A}'s expected surplus window."
        )
    if time_sensitive:
        message += " This category is time-sensitive; confirm the safe collection deadline when listing."
    return {
        "publish_by": publish_by.isoformat() + "Z",
        "publish_now": urgent,
        "urgency": "high" if urgent or time_sensitive else "normal",
        "message": message,
        "suggested_quantity_kg": suggested,
        "time_sensitive": time_sensitive,
        "lead_hours": lead,
    }


def forecast_organization(db: Session, org: Organization, days_ahead: int = 1, persist: bool = True) -> dict:
    now = utcnow()
    target_date = datetime.combine((now + timedelta(days=days_ahead)).date(), time(0, 0))
    profile: DonorProfile | None = org.donor_profile
    history_categories = [
        row[0]
        for row in db.query(SurplusHistory.category)
        .filter(SurplusHistory.organization_id == org.id)
        .distinct()
        .order_by(SurplusHistory.category)
        .all()
    ]
    categories = list(dict.fromkeys(history_categories + list((profile.food_categories if profile else []) or [])))
    results: list[dict] = []

    for category in categories:
        rows = (
            db.query(SurplusHistory)
            .filter(
                SurplusHistory.organization_id == org.id,
                SurplusHistory.category == category,
                SurplusHistory.recorded_date <= now,
            )
            .order_by(SurplusHistory.recorded_date.asc())
            .all()
        )
        if not rows:
            continue
        fitted = _fit_predict(rows, target_date)
        if not fitted:
            continue
        recommendation = _recommendation(category, fitted["predicted_kg"], target_date)
        history = [
            {"date": row.recorded_date.date().isoformat(), "actual_kg": round(float(row.unsold_kg), 1)}
            for row in rows[-28:]
        ]
        item = {
            "category": category,
            "category_label": CATEGORY_LABELS.get(category, category.title()),
            "target_date": target_date.date().isoformat(),
            "predicted_kg": fitted["predicted_kg"],
            "confidence": fitted["confidence"],
            "confidence_label": _confidence_label(fitted["confidence"]),
            "method": fitted["method"],
            "sample_size": fitted["sample_size"],
            "trend_pct": fitted["trend_pct"],
            "recommendation": recommendation,
            "history": history,
        }
        results.append(item)
        if persist:
            db.query(WastePrediction).filter(
                WastePrediction.organization_id == org.id,
                WastePrediction.category == category,
                WastePrediction.target_date == target_date,
            ).delete(synchronize_session=False)
            db.add(
                WastePrediction(
                    organization_id=org.id,
                    category=category,
                    target_date=target_date,
                    predicted_kg=fitted["predicted_kg"],
                    confidence=fitted["confidence"],
                    method=fitted["method"],
                    model_version=MODEL_VERSION,
                    sample_size=fitted["sample_size"],
                    recommendation=recommendation,
                    trend_pct=fitted["trend_pct"],
                    created_at=now,
                )
            )

    if results:
        weighted = sum(item["confidence"] * item["sample_size"] for item in results) / sum(item["sample_size"] for item in results)
        total_sample = sum(item["sample_size"] for item in results)
        total_predicted = round(sum(item["predicted_kg"] for item in results), 1)
        urgency = "high" if any(item["recommendation"]["urgency"] == "high" for item in results) else "normal"
    else:
        weighted, total_sample, total_predicted, urgency = 0.0, 0, 0.0, "normal"

    if persist:
        db.commit()

    return {
        "organization_id": org.id,
        "organization_name": org.name,
        "generated_at": now,
        "target_date": target_date.date().isoformat(),
        "model_version": MODEL_VERSION,
        "method": "per-category Random Forest with chronological holdout; weekday baseline for sparse history",
        "has_sufficient_data": total_sample >= 28,
        "confidence": round(weighted, 2),
        "confidence_label": _confidence_label(weighted),
        "data_points": total_sample,
        "total_predicted_kg": total_predicted,
        "urgency": urgency,
        "categories": results,
        "disclaimer": (
            "Predictions are statistical estimates from recorded historical unsold inventory, not guarantees. "
            "Confidence falls when history is short; low-confidence forecasts are labelled accordingly."
        ),
    }


def record_surplus_history(db: Session, organization_id: int, category: str, recorded_date: datetime, unsold_kg: float, source: str = "manual"):
    existing = (
        db.query(SurplusHistory)
        .filter(
            SurplusHistory.organization_id == organization_id,
            SurplusHistory.category == category,
            SurplusHistory.recorded_date == recorded_date,
        )
        .first()
    )
    if existing:
        existing.unsold_kg = unsold_kg
        existing.source = source
        return existing
    row = SurplusHistory(
        organization_id=organization_id,
        category=category,
        recorded_date=recorded_date,
        unsold_kg=unsold_kg,
        source=source,
    )
    db.add(row)
    return row
