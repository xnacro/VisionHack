import hmac
import json
import os
from dataclasses import dataclass

from fastapi import Header, HTTPException


@dataclass(frozen=True)
class Actor:
    user_id: str
    role: str


def _configured_tokens() -> list[tuple[str, Actor]]:
    entries: list[tuple[str, Actor]] = []
    raw_json = os.getenv("CARALAYS_TOKENS_JSON", "").strip()
    if raw_json:
        try:
            data = json.loads(raw_json)
            if isinstance(data, list):
                for item in data:
                    token = str(item.get("token", "")).strip()
                    user_id = str(item.get("user_id", "")).strip()
                    role = str(item.get("role", "")).strip()
                    if token and user_id and role in ("associate", "manager", "reviewer"):
                        entries.append((token, Actor(user_id=user_id, role=role)))
        except ValueError:
            pass
    for env_name, role, default_user in (
        ("CARALAYS_ASSOCIATE_TOKEN", "associate", "associate-1"),
        ("CARALAYS_MANAGER_TOKEN", "manager", "manager-1"),
        ("CARALAYS_REVIEWER_TOKEN", "reviewer", "reviewer-1"),
    ):
        token = os.getenv(env_name, "").strip()
        if token:
            entries.append((token, Actor(user_id=default_user, role=role)))
    return entries


def auth_required() -> bool:
    return os.getenv("CARALAYS_REQUIRE_AUTH") == "1"


def resolve_actor(authorization: str | None) -> Actor | None:
    if not authorization or not authorization.startswith("Bearer "):
        return None
    candidate = authorization[7:].strip()
    if not candidate:
        return None
    matched: Actor | None = None
    for configured, actor in _configured_tokens():
        if hmac.compare_digest(candidate, configured):
            matched = actor
    return matched


def require_actor(authorization: str | None = Header(default=None)) -> Actor:
    tokens = _configured_tokens()
    if not tokens:
        raise HTTPException(
            503,
            "Authentication tokens are not configured. Set CARALAYS_TOKENS_JSON or role token environment variables.",
        )
    actor = resolve_actor(authorization)
    if actor is None:
        raise HTTPException(401, "Valid bearer authentication required.")
    return actor


def require_roles(*allowed_roles: str):
    def dependency(authorization: str | None = Header(default=None)) -> Actor:
        actor = require_actor(authorization)
        if actor.role not in allowed_roles:
            raise HTTPException(403, f"Requires role: {', '.join(allowed_roles)}.")
        return actor

    return dependency


def optional_or_required_actor(authorization: str | None = Header(default=None)) -> Actor:
    if auth_required():
        return require_actor(authorization)
    actor = resolve_actor(authorization)
    return actor if actor is not None else Actor(user_id="local-anonymous", role="associate")
