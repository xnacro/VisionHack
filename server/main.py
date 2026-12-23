from pathlib import Path

from fastapi import FastAPI
from fastapi.staticfiles import StaticFiles

from .controllers.consultations import router

app = FastAPI(title="Caralays")
app.include_router(router)

dist = Path(__file__).resolve().parents[1] / "client" / "dist"
if dist.exists():
    app.mount("/", StaticFiles(directory=dist, html=True), name="client")
