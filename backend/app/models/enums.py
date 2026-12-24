import enum


class UserRole(str, enum.Enum):
    donor = "donor"
    recipient = "recipient"
    volunteer = "volunteer"
    admin = "admin"


class OrganizationType(str, enum.Enum):
    business = "business"
    ngo = "ngo"


class VerificationStatus(str, enum.Enum):
    pending = "pending"
    verified = "verified"
    rejected = "rejected"
    suspended = "suspended"


class ListingStatus(str, enum.Enum):
    available = "available"
    reserved = "reserved"
    assigned = "assigned"
    collected = "collected"
    delivered = "delivered"
    completed = "completed"
    expired = "expired"
    withdrawn = "withdrawn"
    redirected = "redirected"


class RequestStatus(str, enum.Enum):
    pending = "pending"
    approved = "approved"
    rejected = "rejected"
    cancelled = "cancelled"
    expired = "expired"
    completed = "completed"


class AssignmentStatus(str, enum.Enum):
    assigned = "assigned"
    accepted = "accepted"
    picked_up = "picked_up"
    delivered = "delivered"
    completed = "completed"
    cancelled = "cancelled"


class RoutePlanStatus(str, enum.Enum):
    active = "active"
    completed = "completed"
    superseded = "superseded"
    cancelled = "cancelled"


class FoodCategory(str, enum.Enum):
    bakery = "bakery"
    prepared = "prepared"
    produce = "produce"
    dairy = "dairy"
    grains = "grains"
    packaged = "packaged"
    other = "other"


class StorageType(str, enum.Enum):
    ambient = "ambient"
    refrigerated = "refrigerated"
    frozen = "frozen"


class WastePathway(str, enum.Enum):
    compost = "compost"
    animal_feed = "animal_feed"
    biogas = "biogas"
    rendering = "rendering"
    landfill = "landfill"


class ReportStatus(str, enum.Enum):
    open = "open"
    resolved = "resolved"
    dismissed = "dismissed"


class NotificationType(str, enum.Enum):
    request = "request"
    approval = "approval"
    rejection = "rejection"
    assignment = "assignment"
    pickup = "pickup"
    delivery = "delivery"
    completed = "completed"
    moderation = "moderation"
    system = "system"
