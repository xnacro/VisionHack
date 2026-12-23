from pydantic import BaseModel, Field
from typing import Literal

class Needs(BaseModel):
    budget: int | None = Field(None, ge=1, le=1000000)
    color: str = Field("", max_length=50)
    shape: str = Field("", max_length=50)
    size: str = Field("", max_length=50)
    rx: Literal["Unknown", "Verified", "Missing", "Not required"] = "Unknown"


class Input(BaseModel):
    use_model: bool = False
    text: str = Field(min_length=1, max_length=20000)

class Turn(Input):
    previous: Needs = Field(default_factory=Needs)
    speaker: Literal["Customer", "Associate", "Transcript"] = "Customer"
