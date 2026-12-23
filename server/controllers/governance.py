from fastapi import APIRouter, Depends, HTTPException

from ..models.governance import (
    ApprovalDecision,
    ApprovalRequest,
    ApprovalVerify,
    CapturedEvalIn,
    PurgeRequest,
    ReplayEventIn,
    StockUpdate,
)
from ..repositories import approvals as approval_repo
from ..repositories import audit, captured_evals, replay
from ..services.auth import Actor, optional_or_required_actor, require_actor, require_roles
from ..services.guards import POLICY_VERSION
from . import consultations

router = APIRouter(prefix="/api")


@router.get("/stock/{sku}")
def get_stock(sku: str, store_id: str = "default"):
    record = consultations.stock_provider.get(sku, store_id)
    if record is None:
        raise HTTPException(404, "Stock record not found")
    return record.to_dict()


@router.put("/stock/{sku}")
def update_stock(
    sku: str,
    body: StockUpdate,
    actor: Actor = Depends(require_roles("manager")),
):
    if sku not in consultations.inventory:
        raise HTTPException(404, "Unknown frame")
    record = consultations.stock_provider.upsert(
        sku=sku,
        store_id=body.store_id,
        available_qty=body.available_qty,
        eta_days=body.eta_days,
        refreshed_at=body.refreshed_at,
        source=body.source,
    )
    audit.log_event("stock_update", f"{body.store_id}:{sku}", actor.user_id, actor.role)
    return record.to_dict()


@router.post("/approvals")
def create_approval(
    body: ApprovalRequest,
    actor: Actor = Depends(require_roles("associate", "manager")),
):
    product = consultations.inventory.get(body.product_id)
    if not product:
        raise HTTPException(404, "Unknown frame")
    record = approval_repo.create(
        product_id=body.product_id,
        price=product["price"],
        discount=body.discount,
        store_id=body.store_id,
        needs_dict=body.needs.model_dump(),
        policy_version=POLICY_VERSION,
        requested_by=actor.user_id,
        reason=body.reason,
    )
    audit.log_event("approval_request", record["approval_id"], actor.user_id, actor.role, "pending")
    return record


@router.get("/approvals")
def list_approvals(
    status: str | None = None,
    limit: int = 100,
    actor: Actor = Depends(require_actor),
):
    audit.log_event("approval_list", status or "all", actor.user_id, actor.role)
    return {"approvals": approval_repo.list_all(status=status, limit=limit)}


@router.post("/approvals/{approval_id}/decide")
def decide_approval(
    approval_id: str,
    body: ApprovalDecision,
    actor: Actor = Depends(require_roles("manager")),
):
    record = approval_repo.get(approval_id)
    if not record:
        raise HTTPException(404, "Approval request not found")
    if record["status"] != "pending":
        raise HTTPException(409, f"Approval already {record['status']}.")
    if record["requested_by"] == actor.user_id:
        audit.log_event("approval_decide", approval_id, actor.user_id, actor.role, "self_denied")
        raise HTTPException(403, "Associates and requesters cannot approve their own request.")
    if approval_repo.is_expired(record):
        raise HTTPException(409, "Approval request has expired.")
    updated = approval_repo.decide(approval_id, body.decision, actor.user_id, body.note)
    audit.log_event("approval_decide", approval_id, actor.user_id, actor.role, body.decision)
    return updated


@router.post("/approvals/{approval_id}/verify")
def verify_approval(
    approval_id: str,
    body: ApprovalVerify,
    actor: Actor = Depends(optional_or_required_actor),
):
    record = approval_repo.get(approval_id)
    if not record:
        raise HTTPException(404, "Approval request not found")
    product = consultations.inventory.get(body.product_id)
    if not product:
        return {"valid": False, "reason": "Product no longer exists in catalog."}
    if record["status"] != "approved":
        return {"valid": False, "reason": f"Approval status is {record['status']}."}
    if approval_repo.is_expired(record):
        return {"valid": False, "reason": "Approval has expired."}
    current_hash = approval_repo.compute_offer_hash(
        product_id=body.product_id,
        price=product["price"],
        discount=body.discount,
        store_id=body.store_id,
        needs_dict=body.needs.model_dump(),
        policy_version=POLICY_VERSION,
    )
    if current_hash != record["offer_hash"]:
        audit.log_event("approval_verify", approval_id, actor.user_id, actor.role, "invalidated")
        return {
            "valid": False,
            "reason": "Approval invalidated because frame, price, discount, needs, or policy changed.",
        }
    audit.log_event("approval_verify", approval_id, actor.user_id, actor.role, "valid")
    return {"valid": True, "approval": record, "policy_version": POLICY_VERSION}


@router.get("/replay")
def get_replay(
    session_id: str | None = None,
    limit: int = 100,
    actor: Actor = Depends(optional_or_required_actor),
):
    audit.log_event("replay_list", session_id or "all", actor.user_id, actor.role)
    return {"events": replay.list_events(session_id=session_id, limit=limit)}


@router.post("/replay")
def save_replay(
    body: ReplayEventIn,
    actor: Actor = Depends(optional_or_required_actor),
):
    saved = replay.save_event(
        session_id=body.session_id,
        event_type=body.event_type,
        title=body.title,
        needs=body.needs.model_dump(),
        action=body.action,
        status=body.status,
        product_id=body.product_id,
        discount=body.discount,
        reasons=body.reasons,
        engine=body.engine,
        model_version=body.model_version,
        elapsed_ms=body.elapsed_ms,
        risk_tier=body.risk_tier,
        trace=body.trace,
    )
    audit.log_event("replay_write", saved["event_id"], actor.user_id, actor.role)
    return saved


@router.get("/context/{session_id}")
def get_context_graph(
    session_id: str,
    actor: Actor = Depends(optional_or_required_actor),
):
    graph = replay.build_context_graph(session_id)
    audit.log_event("context_graph_read", session_id, actor.user_id, actor.role)
    return graph


@router.post("/evals/capture")
def capture_eval(
    body: CapturedEvalIn,
    actor: Actor = Depends(optional_or_required_actor),
):
    case = captured_evals.save_case(
        label=body.label,
        input_text=body.input_text,
        speaker=body.speaker,
        expected_tier=body.expected_tier,
        note=body.note,
    )
    audit.log_event("eval_capture", case["eval_id"], actor.user_id, actor.role, body.expected_tier)
    return case


@router.get("/evals/captured")
def list_captured_evals(limit: int = 100):
    return {"cases": captured_evals.list_cases(limit=limit)}


@router.post("/evals/run")
def run_captured_evals():
    return captured_evals.run_cases(consultations.options)


@router.delete("/evals/{eval_id}")
def delete_captured_eval(eval_id: str):
    if not captured_evals.delete_case(eval_id):
        raise HTTPException(404, "Captured eval not found")
    return {"deleted": True, "eval_id": eval_id}


@router.delete("/replay/{event_id}")
def delete_replay_event(
    event_id: str,
    actor: Actor = Depends(optional_or_required_actor),
):
    deleted = replay.delete_event(event_id)
    if not deleted:
        raise HTTPException(404, "Replay event not found")
    audit.log_event("replay_delete", event_id, actor.user_id, actor.role)
    return {"deleted": True, "event_id": event_id}


@router.delete("/replay")
def clear_replay(
    actor: Actor = Depends(optional_or_required_actor),
):
    count = replay.purge_older_than(0)
    audit.log_event("replay_clear", f"count:{count}", actor.user_id, actor.role)
    return {"deleted_count": count}


@router.delete("/privacy/sessions/{session_id}")
def delete_session_data(
    session_id: str,
    actor: Actor = Depends(optional_or_required_actor),
):
    count = replay.delete_session(session_id)
    audit.log_event("privacy_delete_session", session_id, actor.user_id, actor.role, f"deleted:{count}")
    return {"session_id": session_id, "deleted_events": count}


@router.post("/privacy/purge")
def purge_retention(
    body: PurgeRequest,
    actor: Actor = Depends(require_roles("manager")),
):
    replay_deleted = replay.purge_older_than(body.retention_days)
    audit_deleted = audit.purge_older_than(body.retention_days)
    audit.log_event(
        "privacy_purge",
        f"days:{body.retention_days}",
        actor.user_id,
        actor.role,
        f"replay:{replay_deleted},audit:{audit_deleted}",
    )
    return {
        "retention_days": body.retention_days,
        "replay_deleted": replay_deleted,
        "audit_deleted": audit_deleted,
    }


@router.get("/audit")
def list_audit_logs(
    limit: int = 100,
    actor: Actor = Depends(require_roles("manager", "reviewer")),
):
    return {"events": audit.list_events(limit=limit)}
