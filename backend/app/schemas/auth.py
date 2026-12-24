from datetime import datetime
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator, model_validator

from app.models.enums import UserRole


def ensure_password_strength(value: str) -> str:
    if len(value) < 8 or not any(c.isalpha() for c in value) or not any(c.isdigit() for c in value):
        raise ValueError("Password must be at least 8 characters and include a letter and a number")
    return value


class LoginIn(BaseModel):
    email: EmailStr
    password: str = Field(min_length=1)


class RegisterIn(BaseModel):
    email: EmailStr
    password: str
    full_name: str = Field(min_length=2, max_length=120)
    phone: str | None = Field(default=None, max_length=30)
    role: Literal["donor", "recipient", "volunteer"]
    # Shared organization fields (donor & recipient)
    organization_name: str | None = Field(default=None, max_length=160)
    organization_description: str | None = Field(default=None, max_length=1000)
    business_type: str | None = None
    address: str | None = None
    area: str | None = None
    city: str | None = "Kathmandu"
    latitude: float | None = Field(default=None, ge=-90, le=90)
    longitude: float | None = Field(default=None, ge=-180, le=180)
    # Donor fields
    food_categories: list[str] | None = None
    operating_hours: str | None = None
    # Recipient fields
    contact_person: str | None = None
    accepted_categories: list[str] | None = None
    storage_capacity_kg: float | None = Field(default=None, ge=0)
    has_refrigeration: bool | None = None
    refrigeration_capacity_kg: float = Field(default=0, ge=0)
    # Volunteer fields
    vehicle_type: str | None = None
    max_capacity_kg: float | None = Field(default=None, gt=0)
    service_areas: list[str] | None = None
    base_latitude: float | None = Field(default=None, ge=-90, le=90)
    base_longitude: float | None = Field(default=None, ge=-180, le=180)

    _password = field_validator("password")(ensure_password_strength)

    @model_validator(mode="after")
    def validate_role_fields(self):
        if self.role in ("donor", "recipient"):
            required = ["organization_name", "address", "area", "latitude", "longitude"]
            for key in required:
                if getattr(self, key) in (None, ""):
                    raise ValueError(f"{key} is required for {self.role} registration")
        if self.role == "donor" and not self.business_type:
            raise ValueError("business_type is required for donor registration")
        if self.role == "recipient":
            if not self.accepted_categories:
                raise ValueError("accepted_categories is required for recipient registration")
            if self.storage_capacity_kg is None or self.storage_capacity_kg <= 0:
                raise ValueError("storage_capacity_kg must be greater than zero for recipients")
        if self.role == "volunteer" and (not self.vehicle_type or self.max_capacity_kg is None):
            raise ValueError("vehicle_type and max_capacity_kg are required for volunteers")
        return self


class VolunteerProfileOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    vehicle_type: str
    max_capacity_kg: float
    service_areas: list[str]
    base_latitude: float
    base_longitude: float
    is_available: bool


class OrganizationBrief(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    name: str
    org_type: str
    area: str
    address: str
    city: str
    latitude: float
    longitude: float
    verification_status: str
    is_demo: bool


class OrganizationOut(OrganizationBrief):
    description: str | None = None
    contact_email: str
    contact_phone: str | None = None
    verification_note: str | None = None
    created_at: datetime
    # Serialized to plain dicts by the service layer; Any avoids Pydantic trying to coerce ORM objects.
    donor_profile: Any = None
    recipient_profile: Any = None


class UserOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    email: EmailStr
    full_name: str
    phone: str | None = None
    role: UserRole
    organization_id: int | None = None
    is_active: bool
    created_at: datetime
    organization: OrganizationBrief | None = None
    volunteer_profile: VolunteerProfileOut | None = None


class TokenOut(BaseModel):
    access_token: str
    token_type: str = "bearer"
    expires_in: int
    user: UserOut


class ProfileOut(BaseModel):
    user: UserOut
    organization: OrganizationOut | None = None
    volunteer_profile: VolunteerProfileOut | None = None


class ChangePasswordIn(BaseModel):
    current_password: str
    new_password: str

    _password = field_validator("new_password")(ensure_password_strength)


class ProfileUpdateIn(BaseModel):
    full_name: str | None = Field(default=None, min_length=2, max_length=120)
    phone: str | None = Field(default=None, max_length=30)
    # Organization profile fields
    description: str | None = Field(default=None, max_length=1000)
    contact_phone: str | None = Field(default=None, max_length=30)
    address: str | None = Field(default=None, max_length=255)
    area: str | None = Field(default=None, max_length=100)
    pickup_instructions: str | None = Field(default=None, max_length=1000)
    operating_hours: str | None = Field(default=None, max_length=120)
    food_categories: list[str] | None = None
    accepted_categories: list[str] | None = None
    storage_capacity_kg: float | None = Field(default=None, ge=0)
    has_refrigeration: bool | None = None
    refrigeration_capacity_kg: float | None = Field(default=None, ge=0)
    # Volunteer fields
    vehicle_type: str | None = None
    max_capacity_kg: float | None = Field(default=None, gt=0)
    service_areas: list[str] | None = None
    base_latitude: float | None = Field(default=None, ge=-90, le=90)
    base_longitude: float | None = Field(default=None, ge=-180, le=180)
    is_available: bool | None = None
