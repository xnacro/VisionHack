from typing import Literal

from fastapi import APIRouter, HTTPException, Request
from fastapi.concurrency import run_in_threadpool

from ..services import speech

router = APIRouter(prefix="/api")
BYTES_PER_SECOND = 16000 * 4


@router.post("/speech")
async def voice(request: Request, language: Literal["auto", "hi", "en"] = "auto"):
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
    return {"text": text}
