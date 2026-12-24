from __future__ import annotations

from app.core.security import utcnow
from app.models import FoodCategory, FoodListing, WastePathway

DISCLAIMER = (
    "FoodCycle is decision support, not a food-safety certification. It never declares food safe from an expiry date. "
    "A trained person must inspect the food and applicable local food-safety requirements and donor policies always take priority."
)

PATHWAY_LABELS = {
    "compost": "Approved composting",
    "animal_feed": "Licensed animal-feed processor (inspection required)",
    "biogas": "Organic waste / biogas processing",
    "rendering": "Rendering / industrial processing",
    "landfill": "Residual waste to landfill (last resort)",
}

DECISION_LABELS = {
    "eligible_for_donation_review": "Eligible for donation review",
    "requires_inspection": "Requires further inspection",
    "not_suitable_for_human": "Not suitable for human consumption",
    "waste_processing": "Route to approved waste processing",
}

# Maximum staging hours by category and storage mode. These are conservative screening thresholds,
# not regulatory limits. Cold-chain categories must be kept cold.
MAX_HOURS = {
    FoodCategory.bakery: {"ambient": 48, "refrigerated": 72, "frozen": 168},
    FoodCategory.produce: {"ambient": 48, "refrigerated": 96, "frozen": 240},
    FoodCategory.dairy: {"refrigerated": 24, "frozen": 72},
    FoodCategory.prepared: {"refrigerated": 12, "frozen": 48},
    FoodCategory.grains: {"ambient": 168, "refrigerated": 240, "frozen": 720},
    FoodCategory.packaged: {"ambient": 168, "refrigerated": 240, "frozen": 720},
    FoodCategory.other: {"ambient": 24, "refrigerated": 48, "frozen": 168},
}
COLD_REQUIRED = {FoodCategory.dairy, FoodCategory.prepared}
HIGH_RISK = {FoodCategory.dairy, FoodCategory.prepared}


def _pathway_for(category: FoodCategory) -> WastePathway:
    if category in (FoodCategory.dairy, FoodCategory.prepared):
        return WastePathway.biogas
    if category == FoodCategory.packaged:
        return WastePathway.landfill
    return WastePathway.compost


def assess_food(data, listing: FoodListing | None = None) -> dict:
    """Rule-based waste decision engine. Inputs may be a WasteDecisionIn or any object with the same attributes."""
    category = FoodCategory(data.category)
    storage = data.storage_history
    hours = float(data.hours_since_prep)
    reasons: list[str] = []
    actions: list[str] = ["Have a trained staff member inspect the food before any transfer."]
    guidance = [
        "Safe collection deadlines and storage history are screening inputs; they do not certify safety.",
        "Follow applicable local food-safety requirements and your organisation's donation policy.",
        "If there is any doubt about safety, do not donate for human consumption.",
    ]

    hard_unsafe = False
    inspection = False

    if data.condition == "spoiled":
        hard_unsafe = True
        reasons.append("The condition was assessed as spoiled.")
    elif data.condition == "poor":
        inspection = True
        reasons.append("The condition was assessed as poor and needs a trained inspector's judgement.")

    if data.visible_mold:
        hard_unsafe = True
        reasons.append("Visible mould was reported.")
    if data.off_odor:
        hard_unsafe = True
        reasons.append("An off odour was reported.")
    if data.temperature_abuse:
        hard_unsafe = True
        reasons.append("Temperature abuse was reported, so the cold chain cannot be verified.")

    # Cold-chain screening
    if category in COLD_REQUIRED and storage in ("ambient", "unrefrigerated"):
        hard_unsafe = True
        reasons.append(f"{category.value.title()} items require cold storage, but the reported storage history was {storage}.")
    elif category in COLD_REQUIRED and storage == "unknown":
        inspection = True
        reasons.append("The cold-storage history is unknown for a temperature-sensitive category.")
    elif category not in COLD_REQUIRED and storage == "unrefrigerated" and category in (FoodCategory.produce, FoodCategory.other):
        inspection = True
        reasons.append("Unrefrigerated storage was reported; shelf life and condition need verification.")

    # Time-in-storage screening
    limit = MAX_HOURS.get(category, {}).get(storage)
    if limit is not None and hours > limit:
        if category in HIGH_RISK:
            hard_unsafe = True
            reasons.append(
                f"{hours:g} hours have passed since preparation in {storage} storage, beyond the conservative {limit}-hour screening window for {category.value}."
            )
        else:
            inspection = True
            reasons.append(
                f"{hours:g} hours have passed since preparation in {storage} storage, beyond the conservative {limit}-hour screening window; the food needs inspection."
            )
    elif limit is None and storage == "refrigerated" and category in COLD_REQUIRED:
        inspection = True
        reasons.append("Cold storage was reported but the duration cannot be screened against a known limit.")

    # Packaging screening
    if data.package_integrity == "opened" and category in HIGH_RISK:
        hard_unsafe = True
        reasons.append(f"Packaging has been opened on a high-risk {category.value} item.")
    elif data.package_integrity in ("damaged", "opened"):
        inspection = True
        reasons.append(f"Packaging condition is '{data.package_integrity}', so the seal and contamination risk need inspection.")

    # Listing deadline is a screening boundary, not a safety clearance
    if listing is not None and listing.safe_deadline < utcnow():
        inspection = True
        reasons.append("The listing's safe collection deadline has passed; it cannot proceed without re-inspection.")

    if data.notes:
        reasons.append("Assessor notes were recorded and must be reviewed during inspection.")

    if hard_unsafe:
        pathway = _pathway_for(category)
        decision = "not_suitable_for_human"
        reasons.append("Do not offer this food for human donation.")
        actions = [
            "Keep this food separate from donation stock and label it clearly.",
            "Do not list or deliver it to a recipient.",
            "Send it only to an approved waste-processing partner; never mix it into human food channels.",
            f"Record the quantity handed to the {PATHWAY_LABELS[pathway.value].lower()} pathway.",
        ]
        return {
            "decision": decision,
            "decision_label": DECISION_LABELS[decision],
            "human_consumption_eligible": False,
            "recommended_pathway": pathway,
            "pathway_label": PATHWAY_LABELS[pathway.value],
            "reasons": reasons,
            "required_actions": actions,
            "applicable_guidance": guidance,
            "disclaimer": DISCLAIMER,
            "listing_id": listing.id if listing is not None else getattr(data, "listing_id", None),
        }

    if inspection:
        pathway = _pathway_for(category)
        decision = "requires_inspection"
        actions = [
            "Pause donation until a trained inspector reviews the food.",
            "Check packaging integrity, odour, appearance, and cold-chain records.",
            "If inspection fails, do not donate; redirect to the suggested processing pathway.",
            "If inspection passes, document the decision before publishing or handing over.",
        ]
        return {
            "decision": decision,
            "decision_label": DECISION_LABELS[decision],
            "human_consumption_eligible": False,
            "recommended_pathway": pathway,
            "pathway_label": f"Contingency if inspection fails: {PATHWAY_LABELS[pathway.value].lower()}",
            "reasons": reasons,
            "required_actions": actions,
            "applicable_guidance": guidance,
            "disclaimer": DISCLAIMER,
            "listing_id": listing.id if listing is not None else getattr(data, "listing_id", None),
        }

    decision = "eligible_for_donation_review"
    reasons.append(
        f"No red flags were identified by the screening rules for {category.value} stored {storage} for {hours:g} hours."
    )
    actions = [
        "Inspect the food visually and by smell at handover; reject it if anything is off.",
        "Confirm the packaging is intact and cold-chain requirements are met during transport.",
        "Deliver before the safe collection deadline and keep handling notes with the donation.",
    ]
    return {
        "decision": decision,
        "decision_label": DECISION_LABELS[decision],
        "human_consumption_eligible": True,
        "recommended_pathway": None,
        "pathway_label": None,
        "reasons": reasons,
        "required_actions": actions,
        "applicable_guidance": guidance,
        "disclaimer": DISCLAIMER,
        "listing_id": listing.id if listing is not None else getattr(data, "listing_id", None),
    }
