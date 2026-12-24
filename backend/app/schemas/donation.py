from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field

from app.models.enums import AssignmentStatus, FoodCategory, ListingStatus, RequestStatus, StorageType, WastePathway
from app.schemas.auth import OrganizationBrief
from app.schemas.listing import ListingBrief, ListingOut


class RequestCreate(BaseModel):
    quantity_kg: float = Field(gt=0)
    message: str | None = Field(default=None, max_length=800)


class ApproveIn(BaseModel):
    auto_assign: bool = True
    volunteer_id: int | None = None
    decision_note: str | None = Field(default=None, max_length=500)


class RejectIn(BaseModel):
    decision_note: str | None = Field(default=None, max_length=500)


class RequestOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    listing_id: int
    recipient_organization_id: int
    quantity_kg: float
    message: str | None
    status: RequestStatus
    decision_note: str | None
    created_at: datetime
    approved_at: datetime | None
    rejected_at: datetime | None
    completed_at: datetime | None
    listing: ListingBrief
    recipient_organization: OrganizationBrief
    requester_name: str | None = None


class MatchOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int | None = None
    listing_id: int
    recipient_organization_id: int
    recipient_name: str
    recipient_area: str
    score: float
    rank: int
    breakdown: dict
    explanation: str
    distance_km: float
    eligible: bool
    accepted_categories: list[str] = []
    storage_capacity_kg: float = 0
    has_refrigeration: bool = False


class DeliveryRecordOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    assignment_id: int
    picked_up_at: datetime | None
    delivered_at: datetime | None
    received_at: datetime | None
    received_by_name: str | None
    quantity_kg: float
    pickup_condition_note: str | None
    delivery_note: str | None
    receipt_note: str | None


class AssignmentOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    listing_id: int
    volunteer_id: int | None
    route_plan_id: int | None
    status: AssignmentStatus
    distance_km: float
    assigned_at: datetime
    accepted_at: datetime | None
    picked_up_at: datetime | None
    delivered_at: datetime | None
    completed_at: datetime | None
    listing: ListingBrief
    volunteer_name: str | None = None
    delivery_record: DeliveryRecordOut | None = None


class PickupIn(BaseModel):
    note: str | None = Field(default=None, max_length=800)
    condition_confirmed: bool = True


class DeliverIn(BaseModel):
    note: str | None = Field(default=None, max_length=800)
    condition_confirmed: bool = True


class ReceiptIn(BaseModel):
    received_by_name: str = Field(min_length=2, max_length=120)
    note: str | None = Field(default=None, max_length=800)
    condition_accepted: bool = True


class AssignmentResult(BaseModel):
    assignment: AssignmentOut
    listing_status: ListingStatus
    message: str


class RouteStop(BaseModel):
    listing_id: int
    kind: str  # pickup or dropoff
    label: str
    address: str
    area: str
    latitude: float
    longitude: float
    deadline: datetime | None = None
    quantity_kg: float | None = None
    urgent: bool = False


class RoutePlanOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    volunteer_id: int | None
    volunteer_name: str | None = None
    status: str
    stops: list[dict]
    geometry: list[list[float]]
    distance_km: float
    duration_min: float
    source: str
    urgent: bool
    notes: str | None
    created_at: datetime
    updated_at: datetime
    assignments: list[AssignmentOut] = []


class RoutePlanIn(BaseModel):
    listing_id: int | None = None
    volunteer_id: int | None = None
    reoptimize: bool = True


class RoutePlanResult(BaseModel):
    route: RoutePlanOut
    message: str


class ApproveResult(BaseModel):
    request: RequestOut
    listing: ListingOut
    assignment: AssignmentOut | None = None
    route: RoutePlanOut | None = None
    message: str


class ReceiptResult(BaseModel):
    request: RequestOut
    listing: ListingOut
    message: str


class WasteDecisionIn(BaseModel):
    listing_id: int | None = None
    category: FoodCategory
    condition: str = Field(pattern="^(excellent|good|fair|poor|spoiled)$")
    storage_history: str = Field(pattern="^(refrigerated|frozen|ambient|unrefrigerated|unknown)$")
    hours_since_prep: float = Field(ge=0, le=720)
    package_integrity: str = Field(pattern="^(sealed|damaged|opened)$")
    temperature_abuse: bool = False
    off_odor: bool = False
    visible_mold: bool = False
    notes: str | None = Field(default=None, max_length=800)


class WasteDecisionOut(BaseModel):
    decision: str
    decision_label: str
    human_consumption_eligible: bool
    recommended_pathway: WastePathway | None
    pathway_label: str | None
    reasons: list[str]
    required_actions: list[str]
    applicable_guidance: list[str]
    disclaimer: str
    listing_id: int | None = None


class RedirectIn(BaseModel):
    pathway: WastePathway
    notes: str | None = Field(default=None, max_length=800)
    assessment: WasteDecisionIn | None = None


class WasteProcessingOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    listing_id: int
    pathway: WastePathway
    quantity_kg: float
    status: str
    recommendation_snapshot: dict
    notes: str | None
    recorded_at: datetime
    processed_at: datetime | None
    listing_title: str | None = None


class ReportCreate(BaseModel):
    reason: str = Field(min_length=3, max_length=80)
    details: str | None = Field(default=None, max_length=800)
