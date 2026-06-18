from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles

from app.database import init_db
from app.routers import ai, boards


def find_frontend_build_dir() -> Path | None:
    current_path = Path(__file__).resolve()
    for candidate in [current_path.parent, *current_path.parents]:
        build_dir = candidate / "frontend" / "out"
        if build_dir.exists():
            return build_dir
    return None


@asynccontextmanager
async def lifespan(app: FastAPI):
    init_db()
    yield


app = FastAPI(lifespan=lifespan)
app.include_router(boards.router)
app.include_router(ai.router)


@app.get("/health")
def health_check():
    return JSONResponse({"status": "ok"})


frontend_build_dir = find_frontend_build_dir()
if frontend_build_dir is not None:
    app.mount(
        "/",
        StaticFiles(directory=frontend_build_dir, html=True),
        name="frontend",
    )
