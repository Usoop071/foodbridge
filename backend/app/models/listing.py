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
from app.models.enums import FoodCategory, ListingStatus, StorageType


class FoodListing(Base):
    __tablename__ = "food_listings"

    id = Column(Integer, primary_key=True)
    organization_id = Column(Integer, ForeignKey("organizations.id", ondelete="CASCADE"), nullable=False, index=True)
    created_by_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    title = Column(String(160), nullable=False)
    description = Column(Text, nullable=True)
    category = Column(Enum(FoodCategory, name="food_category"), nullable=False, index=True)
    quantity_kg = Column(Float, nullable=False)
    servings = Column(Integer, nullable=True)
    allergens = Column(String(255), nullable=True)
    storage_type = Column(Enum(StorageType, name="storage_type"), nullable=False, default=StorageType.ambient)
    requires_refrigeration = Column(Boolean, nullable=False, default=False)
    package_condition = Column(String(40), nullable=False, default="sealed")  # sealed, damaged, opened
    handling_notes = Column(Text, nullable=True)
    prepared_at = Column(DateTime, nullable=False)
    safe_deadline = Column(DateTime, nullable=False, index=True)
    pickup_address = Column(String(255), nullable=False)
    pickup_area = Column(String(100), nullable=False)
    pickup_instructions = Column(Text, nullable=True)
    latitude = Column(Float, nullable=False)
    longitude = Column(Float, nullable=False)
    status = Column(Enum(ListingStatus, name="listing_status"), nullable=False, default=ListingStatus.available, index=True)
    is_demo = Column(Boolean, nullable=False, default=False)
    created_at = Column(DateTime, nullable=False, default=utcnow, index=True)
    updated_at = Column(DateTime, nullable=False, default=utcnow, onupdate=utcnow)
    completed_at = Column(DateTime, nullable=True)
    closed_at = Column(DateTime, nullable=True)

    organization = relationship("Organization", back_populates="listings")
    requests = relationship("DonationRequest", back_populates="listing", cascade="all, delete-orphan")
    matches = relationship("DonationMatch", back_populates="listing", cascade="all, delete-orphan")
    assignments = relationship("CollectionAssignment", back_populates="listing", cascade="all, delete-orphan")
    processing_record = relationship("WasteProcessingRecord", back_populates="listing", uselist=False, cascade="all, delete-orphan")

    __table_args__ = (
        CheckConstraint("quantity_kg > 0", name="ck_listing_quantity_positive"),
        CheckConstraint("safe_deadline > prepared_at", name="ck_listing_deadline_after_prep"),
        CheckConstraint("latitude >= -90 AND latitude <= 90", name="ck_listing_latitude"),
        CheckConstraint("longitude >= -180 AND longitude <= 180", name="ck_listing_longitude"),
    )
