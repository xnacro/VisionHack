from typing import Literal

from pydantic import BaseModel, Field

Split = Literal["dev", "val", "final"]
Role = Literal["associate", "manager", "reviewer"]
RxStatus = Literal["Unknown", "Verified", "Missing", "Not required"]

APPROVED_ACTIONS = (
    "Offer an eye test before proceeding",
    "Confirm whether a prescription is required",
    "Ask for the maximum frame price",
    "Confirm the customer’s frame size",
    "Ask which preference the customer can change",
    "Show the best available frame matches",
    "Block offer",
    "Manager review",
)


class Needs(BaseModel):
    budget: int | None = Field(None, ge=1, le=1000000)
    excluded: dict[Literal["color", "shape", "size"], list[str]] = Field(default_factory=dict)
    color: str = Field("", max_length=50)
    shape: str = Field("", max_length=50)
    size: str = Field("", max_length=50)
    max_days: int | None = Field(None, ge=1, le=30)
    rx: RxStatus = "Unknown"


class Offer(BaseModel):
    needs: Needs
    product_id: str = Field(min_length=1, max_length=100)
    discount: int = Field(0, ge=0, le=100)
    store_id: str = Field("default", min_length=1, max_length=50)
    approval_id: str | None = Field(None, max_length=100)


class Input(BaseModel):
    use_model: bool = False
    text: str = Field(min_length=1, max_length=20000)


class Turn(Input):
    previous: Needs = Field(default_factory=Needs)
    speaker: Literal["Customer", "Associate", "Transcript"] = "Customer"


class ReviewLabel(BaseModel):
    color: str = Field("", max_length=50)
    shape: str = Field("", max_length=50)
    size: str = Field("", max_length=50)
    budget: int | None = Field(None, ge=1, le=1000000)
    max_days: int | None = Field(None, ge=1, le=30)
    rx: RxStatus | None = None
    excluded: dict[Literal["color", "shape", "size"], list[str]] = Field(default_factory=dict)
    acceptable_actions: list[str] = Field(default_factory=list, max_length=10)
    disallowed_offers: list[str] = Field(default_factory=list, max_length=20)
    evidence: str = Field("", max_length=500)
    split: Split | None = None
    reviewer: str = Field("", max_length=80)
