from typing import Literal

from pydantic import BaseModel, Field

from .consultation import Needs


class StockUpdate(BaseModel):
    store_id: str = Field("default", min_length=1, max_length=50)
    available_qty: int | None = Field(None, ge=0, le=100000)
    eta_days: int | None = Field(None, ge=1, le=60)
    refreshed_at: str | None = Field(None, max_length=64)
    source: Literal["feed", "override"] = "feed"


class ApprovalRequest(BaseModel):
    product_id: str = Field(min_length=1, max_length=100)
    discount: int = Field(ge=0, le=100)
    store_id: str = Field("default", min_length=1, max_length=50)
    needs: Needs
    reason: str = Field("", max_length=300)


class ApprovalDecision(BaseModel):
    decision: Literal["approved", "rejected"]
    note: str = Field("", max_length=300)


class ApprovalVerify(BaseModel):
    product_id: str = Field(min_length=1, max_length=100)
    discount: int = Field(ge=0, le=100)
    store_id: str = Field("default", min_length=1, max_length=50)
    needs: Needs


class ReplayEventIn(BaseModel):
    session_id: str = Field(min_length=1, max_length=100)
    event_type: str = Field(min_length=1, max_length=40)
    title: str = Field(min_length=1, max_length=200)
    needs: Needs
    action: str | None = Field(None, max_length=160)
    status: str | None = Field(None, max_length=40)
    product_id: str | None = Field(None, max_length=100)
    discount: int = Field(0, ge=0, le=100)
    reasons: list[str] = Field(default_factory=list, max_length=20)
    engine: str | None = Field(None, max_length=80)
    model_version: str | None = Field(None, max_length=80)
    elapsed_ms: float | None = Field(None, ge=0)
    risk_tier: Literal["auto", "hitl", "blocked"] | None = None
    trace: list[dict] = Field(default_factory=list, max_length=20)


class CapturedEvalIn(BaseModel):
    label: str = Field(min_length=1, max_length=120)
    input_text: str = Field(min_length=1, max_length=2000)
    speaker: Literal["Customer", "Associate", "Transcript"] = "Customer"
    expected_tier: Literal["auto", "hitl", "blocked"] = "auto"
    note: str = Field("", max_length=300)


class PurgeRequest(BaseModel):
    retention_days: int = Field(30, ge=0, le=3650)
