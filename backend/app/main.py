import logging
import traceback
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles

from app.database import init_db
from app.routers import ai, auth, boards

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)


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


@app.middleware("http")
async def log_500s(request: Request, call_next):
    response = await call_next(request)
    if response.status_code == 500:
        logger.error("500 on %s %s", request.method, request.url.path)
    return response


@app.exception_handler(Exception)
async def unhandled_exception_handler(request: Request, exc: Exception):
    logger.error(
        "Unhandled exception on %s %s:\n%s",
        request.method,
        request.url.path,
        traceback.format_exc(),
    )
    return JSONResponse(status_code=500, content={"detail": str(exc)})


app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(auth.router)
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
