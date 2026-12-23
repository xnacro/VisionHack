from typing import Literal

from fastapi import APIRouter, Depends, Header, HTTPException, Request
from fastapi.concurrency import run_in_threadpool

from ..repositories import audit
from ..services import speech
from ..services.auth import Actor, optional_or_required_actor

router = APIRouter(prefix="/api")
BYTES_PER_SECOND = 16000 * 4


@router.post("/speech")
async def voice(
    request: Request,
    language: Literal["auto", "hi", "en"] = "auto",
    consent: bool = False,
    x_recording_consent: str | None = Header(default=None),
    actor: Actor = Depends(optional_or_required_actor),
):
    consented = consent or (x_recording_consent or "").strip().lower() in ("1", "true", "yes")
    if not consented:
        audit.log_event("speech_transcribe", f"lang:{language}", actor.user_id, actor.role, "no_consent")
        raise HTTPException(403, "Explicit recording consent is required before transcribing audio.")
    if not speech.ready():
        raise HTTPException(503, "Local Whisper is unavailable. Type this turn instead.")
    data = bytearray()
    async for chunk in request.stream():
        if len(data) + len(chunk) > 31 * BYTES_PER_SECOND:
            raise HTTPException(413, "Record up to 30 seconds per turn.")
        data.extend(chunk)
    if len(data) < BYTES_PER_SECOND // 3 or len(data) % 4:
        raise HTTPException(422, "Record a longer message.")
    try:
        text = await run_in_threadpool(
            speech.transcribe, data, None if language == "auto" else language
        )
    except (RuntimeError, ValueError, OSError) as exc:
        raise HTTPException(422, "Could not transcribe this turn. Try again or type it.") from exc
    if not text:
        raise HTTPException(422, "No speech detected. Try again closer to the microphone.")
    audit.log_event("speech_transcribe", f"lang:{language}", actor.user_id, actor.role, "ok")
    return {"text": text}
