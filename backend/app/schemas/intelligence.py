from datetime import date

from pydantic import BaseModel, Field

from app.models.enums import FoodCategory


class SurplusHistoryIn(BaseModel):
    category: FoodCategory
    unsold_kg: float = Field(ge=0, le=10000)
    recorded_date: date | None = None


class ProcessingStatusIn(BaseModel):
    status: str = Field(pattern="^(recorded|received|processed)$")
    notes: str | None = Field(default=None, max_length=800)
