from datetime import datetime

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
    UniqueConstraint,
)
from sqlalchemy.orm import relationship

from app.core.security import utcnow
from app.db.session import Base
from app.models.enums import OrganizationType, UserRole, VerificationStatus


class User(Base):
    __tablename__ = "users"

    id = Column(Integer, primary_key=True)
    email = Column(String(255), unique=True, nullable=False, index=True)
    clerk_user_id = Column(String(255), unique=True, nullable=True, index=True)
    # Legacy column kept for existing databases; Clerk manages credentials, so this is a placeholder.
    password_hash = Column(String(255), nullable=False, default="!clerk-managed")
    full_name = Column(String(120), nullable=False)
    phone = Column(String(30), nullable=True)
    role = Column(Enum(UserRole, name="user_role"), nullable=False, index=True)
    organization_id = Column(Integer, ForeignKey("organizations.id", ondelete="SET NULL"), nullable=True, index=True)
    is_active = Column(Boolean, nullable=False, default=True)
    created_at = Column(DateTime, nullable=False, default=utcnow)
    updated_at = Column(DateTime, nullable=False, default=utcnow, onupdate=utcnow)

    organization = relationship("Organization", back_populates="users", foreign_keys=[organization_id])
    volunteer_profile = relationship("VolunteerProfile", back_populates="user", uselist=False, cascade="all, delete-orphan")


class Organization(Base):
    __tablename__ = "organizations"

    id = Column(Integer, primary_key=True)
    name = Column(String(160), nullable=False, index=True)
    org_type = Column(Enum(OrganizationType, name="organization_type"), nullable=False, index=True)
    description = Column(Text, nullable=True)
    contact_email = Column(String(255), nullable=False)
    contact_phone = Column(String(30), nullable=True)
    address = Column(String(255), nullable=False)
    area = Column(String(100), nullable=False)
    city = Column(String(100), nullable=False, default="Kathmandu")
    latitude = Column(Float, nullable=False)
    longitude = Column(Float, nullable=False)
    verification_status = Column(
        Enum(VerificationStatus, name="verification_status"), nullable=False, default=VerificationStatus.pending, index=True
    )
    verification_note = Column(Text, nullable=True)
    is_demo = Column(Boolean, nullable=False, default=False)
    created_at = Column(DateTime, nullable=False, default=utcnow)
    updated_at = Column(DateTime, nullable=False, default=utcnow, onupdate=utcnow)

    users = relationship("User", back_populates="organization", foreign_keys="User.organization_id")
    donor_profile = relationship("DonorProfile", back_populates="organization", uselist=False, cascade="all, delete-orphan")
    recipient_profile = relationship("RecipientProfile", back_populates="organization", uselist=False, cascade="all, delete-orphan")
    listings = relationship("FoodListing", back_populates="organization")

    __table_args__ = (
        CheckConstraint("latitude >= -90 AND latitude <= 90", name="ck_org_latitude"),
        CheckConstraint("longitude >= -180 AND longitude <= 180", name="ck_org_longitude"),
    )


class DonorProfile(Base):
    __tablename__ = "donor_profiles"

    id = Column(Integer, primary_key=True)
    organization_id = Column(Integer, ForeignKey("organizations.id", ondelete="CASCADE"), nullable=False, unique=True, index=True)
    business_type = Column(String(60), nullable=False)  # restaurant, bakery, grocery, other
    food_categories = Column(JSON, nullable=False, default=list)
    operating_hours = Column(String(120), nullable=True)
    pickup_instructions = Column(Text, nullable=True)
    created_at = Column(DateTime, nullable=False, default=utcnow)
    updated_at = Column(DateTime, nullable=False, default=utcnow, onupdate=utcnow)

    organization = relationship("Organization", back_populates="donor_profile")


class RecipientProfile(Base):
    __tablename__ = "recipient_profiles"

    id = Column(Integer, primary_key=True)
    organization_id = Column(Integer, ForeignKey("organizations.id", ondelete="CASCADE"), nullable=False, unique=True, index=True)
    contact_person = Column(String(120), nullable=True)
    accepted_categories = Column(JSON, nullable=False, default=list)
    storage_capacity_kg = Column(Float, nullable=False, default=0)
    has_refrigeration = Column(Boolean, nullable=False, default=False)
    refrigeration_capacity_kg = Column(Float, nullable=False, default=0)
    operating_hours = Column(String(120), nullable=True)
    created_at = Column(DateTime, nullable=False, default=utcnow)
    updated_at = Column(DateTime, nullable=False, default=utcnow, onupdate=utcnow)

    organization = relationship("Organization", back_populates="recipient_profile")

    __table_args__ = (
        CheckConstraint("storage_capacity_kg >= 0", name="ck_recipient_storage_nonnegative"),
        CheckConstraint("refrigeration_capacity_kg >= 0", name="ck_recipient_refrigeration_nonnegative"),
    )


class VolunteerProfile(Base):
    __tablename__ = "volunteer_profiles"

    id = Column(Integer, primary_key=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, unique=True, index=True)
    vehicle_type = Column(String(50), nullable=False, default="motorbike")
    max_capacity_kg = Column(Float, nullable=False, default=25)
    service_areas = Column(JSON, nullable=False, default=list)
    base_latitude = Column(Float, nullable=False, default=27.7172)
    base_longitude = Column(Float, nullable=False, default=85.3240)
    is_available = Column(Boolean, nullable=False, default=True)
    created_at = Column(DateTime, nullable=False, default=utcnow)
    updated_at = Column(DateTime, nullable=False, default=utcnow, onupdate=utcnow)

    user = relationship("User", back_populates="volunteer_profile")

    __table_args__ = (CheckConstraint("max_capacity_kg > 0", name="ck_volunteer_capacity_positive"),)


class SurplusHistory(Base):
    """Historical unsold inventory recorded per organization, category, and day. Training data for WasteWise."""

    __tablename__ = "surplus_history"

    id = Column(Integer, primary_key=True)
    organization_id = Column(Integer, ForeignKey("organizations.id", ondelete="CASCADE"), nullable=False, index=True)
    category = Column(String(40), nullable=False, index=True)
    recorded_date = Column(DateTime, nullable=False, index=True)
    unsold_kg = Column(Float, nullable=False)
    source = Column(String(40), nullable=False, default="manual")
    created_at = Column(DateTime, nullable=False, default=utcnow)

    __table_args__ = (
        UniqueConstraint("organization_id", "category", "recorded_date", name="uq_surplus_history_day"),
        CheckConstraint("unsold_kg >= 0", name="ck_surplus_history_nonnegative"),
    )
