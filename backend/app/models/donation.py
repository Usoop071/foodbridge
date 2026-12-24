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
from app.models.enums import AssignmentStatus, RequestStatus, RoutePlanStatus


class DonationRequest(Base):
    __tablename__ = "donation_requests"

    id = Column(Integer, primary_key=True)
    listing_id = Column(Integer, ForeignKey("food_listings.id", ondelete="CASCADE"), nullable=False, index=True)
    recipient_organization_id = Column(Integer, ForeignKey("organizations.id", ondelete="CASCADE"), nullable=False, index=True)
    requested_by_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    quantity_kg = Column(Float, nullable=False)
    message = Column(Text, nullable=True)
    status = Column(Enum(RequestStatus, name="request_status"), nullable=False, default=RequestStatus.pending, index=True)
    decision_note = Column(Text, nullable=True)
    created_at = Column(DateTime, nullable=False, default=utcnow, index=True)
    approved_at = Column(DateTime, nullable=True)
    rejected_at = Column(DateTime, nullable=True)
    completed_at = Column(DateTime, nullable=True)

    listing = relationship("FoodListing", back_populates="requests")
    recipient_organization = relationship("Organization")
    requested_by = relationship("User")

    __table_args__ = (CheckConstraint("quantity_kg > 0", name="ck_request_quantity_positive"),)


class DonationMatch(Base):
    __tablename__ = "donation_matches"

    id = Column(Integer, primary_key=True)
    listing_id = Column(Integer, ForeignKey("food_listings.id", ondelete="CASCADE"), nullable=False, index=True)
    recipient_organization_id = Column(Integer, ForeignKey("organizations.id", ondelete="CASCADE"), nullable=False, index=True)
    score = Column(Float, nullable=False)
    rank = Column(Integer, nullable=False, default=1)
    breakdown = Column(JSON, nullable=False, default=dict)
    explanation = Column(Text, nullable=False)
    distance_km = Column(Float, nullable=False, default=0)
    eligible = Column(Boolean, nullable=False, default=True)
    generated_at = Column(DateTime, nullable=False, default=utcnow)

    listing = relationship("FoodListing", back_populates="matches")
    recipient_organization = relationship("Organization")

    __table_args__ = (
        CheckConstraint("score >= 0 AND score <= 100", name="ck_match_score_range"),
        CheckConstraint("rank >= 1", name="ck_match_rank_positive"),
    )


class RoutePlan(Base):
    __tablename__ = "route_plans"

    id = Column(Integer, primary_key=True)
    volunteer_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True, index=True)
    status = Column(Enum(RoutePlanStatus, name="route_plan_status"), nullable=False, default=RoutePlanStatus.active, index=True)
    stops = Column(JSON, nullable=False, default=list)
    geometry = Column(JSON, nullable=False, default=list)
    distance_km = Column(Float, nullable=False, default=0)
    duration_min = Column(Float, nullable=False, default=0)
    source = Column(String(30), nullable=False, default="fallback")  # osrm or fallback (great-circle estimate)
    urgent = Column(Boolean, nullable=False, default=False)
    notes = Column(Text, nullable=True)
    created_at = Column(DateTime, nullable=False, default=utcnow)
    updated_at = Column(DateTime, nullable=False, default=utcnow, onupdate=utcnow)

    volunteer = relationship("User")
    assignments = relationship("CollectionAssignment", back_populates="route_plan")


class CollectionAssignment(Base):
    __tablename__ = "collection_assignments"

    id = Column(Integer, primary_key=True)
    listing_id = Column(Integer, ForeignKey("food_listings.id", ondelete="CASCADE"), nullable=False, index=True)
    volunteer_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True, index=True)
    route_plan_id = Column(Integer, ForeignKey("route_plans.id", ondelete="SET NULL"), nullable=True, index=True)
    status = Column(Enum(AssignmentStatus, name="assignment_status"), nullable=False, default=AssignmentStatus.assigned, index=True)
    distance_km = Column(Float, nullable=False, default=0)
    assigned_at = Column(DateTime, nullable=False, default=utcnow)
    accepted_at = Column(DateTime, nullable=True)
    picked_up_at = Column(DateTime, nullable=True)
    delivered_at = Column(DateTime, nullable=True)
    completed_at = Column(DateTime, nullable=True)
    cancelled_at = Column(DateTime, nullable=True)

    listing = relationship("FoodListing", back_populates="assignments")
    volunteer = relationship("User")
    route_plan = relationship("RoutePlan", back_populates="assignments")
    delivery_record = relationship("DeliveryRecord", back_populates="assignment", uselist=False, cascade="all, delete-orphan")

    __table_args__ = (CheckConstraint("distance_km >= 0", name="ck_assignment_distance_nonnegative"),)


class DeliveryRecord(Base):
    __tablename__ = "delivery_records"

    id = Column(Integer, primary_key=True)
    assignment_id = Column(Integer, ForeignKey("collection_assignments.id", ondelete="CASCADE"), nullable=False, unique=True, index=True)
    picked_up_at = Column(DateTime, nullable=True)
    delivered_at = Column(DateTime, nullable=True)
    received_at = Column(DateTime, nullable=True)
    received_by_name = Column(String(120), nullable=True)
    quantity_kg = Column(Float, nullable=False, default=0)
    pickup_condition_note = Column(Text, nullable=True)
    delivery_note = Column(Text, nullable=True)
    receipt_note = Column(Text, nullable=True)
    created_at = Column(DateTime, nullable=False, default=utcnow)
    updated_at = Column(DateTime, nullable=False, default=utcnow, onupdate=utcnow)

    assignment = relationship("CollectionAssignment", back_populates="delivery_record")
