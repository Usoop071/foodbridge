from sqlalchemy import (
    Boolean,
    CheckConstraint,
    Column,
    DateTime,
    Enum,
    Float,
    ForeignKey,
    Integer,
    JSON,
    String,
    Text,
)
from sqlalchemy.orm import relationship

from app.core.security import utcnow
from app.db.session import Base
from app.models.enums import NotificationType, ReportStatus, WastePathway


class WastePrediction(Base):
    __tablename__ = "waste_predictions"

    id = Column(Integer, primary_key=True)
    organization_id = Column(Integer, ForeignKey("organizations.id", ondelete="CASCADE"), nullable=False, index=True)
    category = Column(String(40), nullable=False, index=True)
    target_date = Column(DateTime, nullable=False, index=True)
    predicted_kg = Column(Float, nullable=False)
    confidence = Column(Float, nullable=False)
    method = Column(String(50), nullable=False)
    model_version = Column(String(30), nullable=False, default="wastewise-v1")
    sample_size = Column(Integer, nullable=False, default=0)
    recommendation = Column(JSON, nullable=False, default=dict)
    trend_pct = Column(Float, nullable=True)
    created_at = Column(DateTime, nullable=False, default=utcnow)

    __table_args__ = (
        CheckConstraint("predicted_kg >= 0", name="ck_prediction_nonnegative"),
        CheckConstraint("confidence >= 0 AND confidence <= 1", name="ck_prediction_confidence_range"),
    )


class WasteProcessingRecord(Base):
    __tablename__ = "waste_processing_records"

    id = Column(Integer, primary_key=True)
    listing_id = Column(Integer, ForeignKey("food_listings.id", ondelete="CASCADE"), nullable=False, unique=True, index=True)
    pathway = Column(Enum(WastePathway, name="waste_pathway"), nullable=False, index=True)
    quantity_kg = Column(Float, nullable=False)
    status = Column(String(30), nullable=False, default="recorded")  # recorded, received, processed
    recommendation_snapshot = Column(JSON, nullable=False, default=dict)
    notes = Column(Text, nullable=True)
    recorded_by_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    recorded_at = Column(DateTime, nullable=False, default=utcnow, index=True)
    processed_at = Column(DateTime, nullable=True)

    listing = relationship("FoodListing", back_populates="processing_record")
    recorded_by = relationship("User")

    __table_args__ = (CheckConstraint("quantity_kg > 0", name="ck_processing_quantity_positive"),)


class Notification(Base):
    __tablename__ = "notifications"

    id = Column(Integer, primary_key=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    type = Column(Enum(NotificationType, name="notification_type"), nullable=False, default=NotificationType.system)
    title = Column(String(160), nullable=False)
    message = Column(Text, nullable=False)
    link = Column(String(255), nullable=True)
    is_read = Column(Boolean, nullable=False, default=False, index=True)
    created_at = Column(DateTime, nullable=False, default=utcnow, index=True)

    user = relationship("User")


class AuditLog(Base):
    __tablename__ = "audit_logs"

    id = Column(Integer, primary_key=True)
    actor_user_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True, index=True)
    action = Column(String(80), nullable=False, index=True)
    entity_type = Column(String(60), nullable=False)
    entity_id = Column(Integer, nullable=True, index=True)
    details = Column(JSON, nullable=False, default=dict)
    created_at = Column(DateTime, nullable=False, default=utcnow, index=True)

    actor = relationship("User")


class ListingReport(Base):
    __tablename__ = "listing_reports"

    id = Column(Integer, primary_key=True)
    listing_id = Column(Integer, ForeignKey("food_listings.id", ondelete="CASCADE"), nullable=False, index=True)
    reporter_user_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    reason = Column(String(80), nullable=False)
    details = Column(Text, nullable=True)
    status = Column(Enum(ReportStatus, name="report_status"), nullable=False, default=ReportStatus.open, index=True)
    resolution_note = Column(Text, nullable=True)
    resolved_by_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    created_at = Column(DateTime, nullable=False, default=utcnow)
    resolved_at = Column(DateTime, nullable=True)

    listing = relationship("FoodListing")
    reporter = relationship("User", foreign_keys=[reporter_user_id])
    resolved_by = relationship("User", foreign_keys=[resolved_by_id])
