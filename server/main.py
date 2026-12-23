from pathlib import Path

from fastapi import FastAPI
from fastapi.staticfiles import StaticFiles

from .controllers.audio import router as audio_router
from .controllers.consultations import router
from .controllers.governance import router as governance_router

app = FastAPI(title="Caralays")
app.include_router(router)
app.include_router(audio_router)
app.include_router(governance_router)

dist = Path(__file__).resolve().parents[1] / "client" / "dist"
if dist.exists():
    app.mount("/", StaticFiles(directory=dist, html=True), name="client")
