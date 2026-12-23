from typing import Literal

from pydantic import BaseModel, Field


class Needs(BaseModel):
    budget: int | None = Field(None, ge=1, le=1000000)
    excluded: dict[Literal["color", "shape", "size"], list[str]] = Field(default_factory=dict)
    color: str = Field("", max_length=50)
    shape: str = Field("", max_length=50)
    size: str = Field("", max_length=50)
    max_days: int | None = Field(None, ge=1, le=30)
    rx: Literal["Unknown", "Verified", "Missing", "Not required"] = "Unknown"


class Offer(BaseModel):
    needs: Needs
    product_id: str = Field(min_length=1, max_length=100)
    discount: int = Field(0, ge=0, le=100)


class Input(BaseModel):
    use_model: bool = False
    text: str = Field(min_length=1, max_length=20000)


class Turn(Input):
    previous: Needs = Field(default_factory=Needs)
    speaker: Literal["Customer", "Associate", "Transcript"] = "Customer"
