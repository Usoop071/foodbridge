from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field

from app.models.enums import NotificationType, ReportStatus, UserRole, VerificationStatus
from app.schemas.listing import ListingBrief
from app.schemas.auth import UserOut


class NotificationOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    type: NotificationType
    title: str
    message: str
    link: str | None
    is_read: bool
    created_at: datetime


class NotificationListOut(BaseModel):
    items: list[NotificationOut]
    unread_count: int


class OrgVerifyIn(BaseModel):
    status: VerificationStatus
    note: str | None = Field(default=None, max_length=500)


class UserStatusIn(BaseModel):
    is_active: bool


class ReportOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    listing_id: int
    reason: str
    details: str | None
    status: ReportStatus
    resolution_note: str | None
    created_at: datetime
    resolved_at: datetime | None
    listing: ListingBrief | None = None
    reporter_name: str | None = None
    resolved_by_name: str | None = None


class ReportResolveIn(BaseModel):
    action: str = Field(pattern="^(resolve|dismiss)$")
    resolution_note: str | None = Field(default=None, max_length=800)
    withdraw_listing: bool = False


class AuditOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    actor_user_id: int | None
    action: str
    entity_type: str
    entity_id: int | None
    details: dict
    created_at: datetime
    actor_name: str | None = None


class AdminOverviewOut(BaseModel):
    users_by_role: dict[str, int]
    organizations_by_status: dict[str, int]
    listings_by_status: dict[str, int]
    open_reports: int
    active_listings: int
    pending_requests: int
    active_routes: int
    completed_kg: float
    completed_donations: int
    pending_verifications: int
    recent_audit: list[AuditOut]
