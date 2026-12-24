from datetime import datetime, timedelta, timezone
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from app.core.security import utcnow
from app.models.enums import FoodCategory, ListingStatus, StorageType
from app.schemas.auth import OrganizationBrief


def to_naive_utc(value: Any) -> datetime | None:
    """Parse ISO strings / aware datetimes from clients and store naive UTC consistently."""
    if value is None or value == "":
        return None
    if isinstance(value, str):
        value = datetime.fromisoformat(value.replace("Z", "+00:00"))
    if not isinstance(value, datetime):
        raise ValueError("Expected an ISO-8601 datetime")
    if value.tzinfo is not None:
        return value.astimezone(timezone.utc).replace(tzinfo=None)
    return value


class ListingCreate(BaseModel):
    title: str = Field(min_length=3, max_length=160)
    description: str | None = Field(default=None, max_length=1500)
    category: FoodCategory
    quantity_kg: float = Field(gt=0, le=10000)
    servings: int | None = Field(default=None, ge=1, le=100000)
    allergens: str | None = Field(default=None, max_length=255)
    storage_type: StorageType
    requires_refrigeration: bool = False
    package_condition: Literal["sealed", "damaged", "opened"] = "sealed"
    handling_notes: str | None = Field(default=None, max_length=1000)
    prepared_at: datetime
    safe_deadline: datetime
    pickup_address: str | None = Field(default=None, max_length=255)
    pickup_area: str | None = Field(default=None, max_length=100)
    pickup_instructions: str | None = Field(default=None, max_length=1000)
    latitude: float | None = Field(default=None, ge=-90, le=90)
    longitude: float | None = Field(default=None, ge=-180, le=180)

    _prep = field_validator("prepared_at", mode="before")(to_naive_utc)
    _deadline = field_validator("safe_deadline", mode="before")(to_naive_utc)

    @model_validator(mode="after")
    def validate_dates(self):
        if self.safe_deadline <= self.prepared_at:
            raise ValueError("Safe collection deadline must be after the preparation time")
        if self.prepared_at > utcnow() + timedelta(minutes=10):
            raise ValueError("Preparation time cannot be in the future")
        return self


class ListingUpdate(BaseModel):
    title: str | None = Field(default=None, min_length=3, max_length=160)
    description: str | None = Field(default=None, max_length=1500)
    quantity_kg: float | None = Field(default=None, gt=0, le=10000)
    servings: int | None = Field(default=None, ge=1, le=100000)
    allergens: str | None = Field(default=None, max_length=255)
    storage_type: StorageType | None = None
    requires_refrigeration: bool | None = None
    handling_notes: str | None = Field(default=None, max_length=1000)
    safe_deadline: datetime | None = None
    pickup_instructions: str | None = Field(default=None, max_length=1000)

    _deadline = field_validator("safe_deadline", mode="before")(to_naive_utc)


class ListingOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    organization_id: int
    title: str
    description: str | None
    category: FoodCategory
    quantity_kg: float
    servings: int | None
    allergens: str | None
    storage_type: StorageType
    requires_refrigeration: bool
    package_condition: str
    handling_notes: str | None
    prepared_at: datetime
    safe_deadline: datetime
    pickup_address: str
    pickup_area: str
    pickup_instructions: str | None
    latitude: float
    longitude: float
    status: ListingStatus
    is_demo: bool
    created_at: datetime
    updated_at: datetime
    completed_at: datetime | None
    organization: OrganizationBrief
    # Viewer-specific enrichment
    match_score: float | None = None
    match_reasons: list[str] | None = None
    distance_km: float | None = None
    hours_to_deadline: float | None = None
    urgency: Literal["critical", "urgent", "normal", "closed"] | None = None
    open_reports: int | None = None


class ListingBrief(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    title: str
    category: FoodCategory
    quantity_kg: float
    status: ListingStatus
    safe_deadline: datetime
    pickup_area: str
    pickup_address: str
    latitude: float
    longitude: float
    storage_type: StorageType
    requires_refrigeration: bool
    organization: OrganizationBrief | None = None
