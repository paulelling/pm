from pathlib import Path

import pytest
from fastapi.testclient import TestClient

import app.database as database
from app.main import app, find_frontend_build_dir

client = TestClient(app)


@pytest.fixture(autouse=True)
def reset_db(monkeypatch, tmp_path):
    db_file = tmp_path / "project_management.db"
    monkeypatch.setattr(database, "DB_PATH", db_file)
    database.init_db()
    yield


def _register_and_login(username: str = "alice", password: str = "secret123") -> str:
    client.post("/api/auth/register", json={"username": username, "password": password})
    resp = client.post("/api/auth/login", json={"username": username, "password": password})
    return resp.json()["token"]


def _auth(token: str) -> dict:
    return {"Authorization": f"Bearer {token}"}


# ── Static / health ───────────────────────────────────────────────────────────

def test_find_frontend_build_dir_finds_project_output():
    build_dir = find_frontend_build_dir()
    assert build_dir is not None
    assert build_dir.name == "out"
    assert build_dir.is_dir()


def test_root_serves_html_when_frontend_build_exists():
    response = client.get("/")
    assert response.status_code == 200
    assert response.headers["content-type"].startswith("text/html")


def test_health_check():
    response = client.get("/health")
    assert response.status_code == 200
    assert response.json() == {"status": "ok"}
