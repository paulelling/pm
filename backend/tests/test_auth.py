from datetime import datetime, timedelta, timezone

import jwt
import pytest
from fastapi.testclient import TestClient

import app.database as database
import app.auth as auth_module
from app.main import app

client = TestClient(app)


@pytest.fixture(autouse=True)
def reset_db(monkeypatch, tmp_path):
    db_file = tmp_path / "project_management.db"
    monkeypatch.setattr(database, "DB_PATH", db_file)
    database.init_db()
    yield


def _auth(token: str) -> dict:
    return {"Authorization": f"Bearer {token}"}


# ── Register ──────────────────────────────────────────────────────────────────

def test_register_creates_user():
    response = client.post(
        "/api/auth/register",
        json={"username": "alice", "password": "secret123"},
    )
    assert response.status_code == 201
    data = response.json()
    assert "token" in data
    assert data["user"]["username"] == "alice"
    assert "id" in data["user"]


def test_register_returns_usable_token():
    resp = client.post(
        "/api/auth/register",
        json={"username": "alice", "password": "secret123"},
    )
    token = resp.json()["token"]
    me = client.get("/api/auth/me", headers=_auth(token))
    assert me.status_code == 200
    assert me.json()["username"] == "alice"


def test_register_rejects_duplicate_username():
    client.post("/api/auth/register", json={"username": "alice", "password": "secret123"})
    response = client.post(
        "/api/auth/register", json={"username": "alice", "password": "other123"}
    )
    assert response.status_code == 409


def test_register_rejects_short_username():
    response = client.post("/api/auth/register", json={"username": "a", "password": "secret123"})
    assert response.status_code == 422


def test_register_rejects_short_password():
    response = client.post("/api/auth/register", json={"username": "alice", "password": "12345"})
    assert response.status_code == 422


# ── Login ─────────────────────────────────────────────────────────────────────

def test_login_returns_token():
    client.post("/api/auth/register", json={"username": "alice", "password": "secret123"})
    response = client.post("/api/auth/login", json={"username": "alice", "password": "secret123"})
    assert response.status_code == 200
    data = response.json()
    assert "token" in data
    assert data["user"]["username"] == "alice"


def test_login_rejects_wrong_password():
    client.post("/api/auth/register", json={"username": "alice", "password": "secret123"})
    response = client.post("/api/auth/login", json={"username": "alice", "password": "wrong"})
    assert response.status_code == 401


def test_login_rejects_unknown_user():
    response = client.post("/api/auth/login", json={"username": "ghost", "password": "secret"})
    assert response.status_code == 401


# ── Me ────────────────────────────────────────────────────────────────────────

def test_me_returns_current_user():
    reg = client.post("/api/auth/register", json={"username": "alice", "password": "secret123"})
    token = reg.json()["token"]
    response = client.get("/api/auth/me", headers=_auth(token))
    assert response.status_code == 200
    assert response.json()["username"] == "alice"


def test_me_rejects_missing_token():
    response = client.get("/api/auth/me")
    assert response.status_code in (401, 403)


def test_me_rejects_invalid_token():
    response = client.get("/api/auth/me", headers=_auth("not.a.real.token"))
    assert response.status_code == 401


def test_me_rejects_expired_token():
    expired = jwt.encode(
        {
            "sub": "user-1",
            "username": "alice",
            "exp": datetime.now(timezone.utc) - timedelta(days=1),
        },
        auth_module.SECRET_KEY,
        algorithm=auth_module.ALGORITHM,
    )
    response = client.get("/api/auth/me", headers=_auth(expired))
    assert response.status_code == 401


def test_me_rejects_token_with_missing_fields():
    bad_token = jwt.encode(
        {"exp": datetime.now(timezone.utc) + timedelta(hours=1)},
        auth_module.SECRET_KEY,
        algorithm=auth_module.ALGORITHM,
    )
    response = client.get("/api/auth/me", headers=_auth(bad_token))
    assert response.status_code == 401


def test_me_returns_404_when_user_deleted_from_db():
    reg = client.post("/api/auth/register", json={"username": "alice", "password": "secret123"})
    token = reg.json()["token"]
    user_id = reg.json()["user"]["id"]

    with database.get_write_connection() as connection:
        connection.execute("DELETE FROM users WHERE id = ?", (user_id,))
        connection.commit()

    response = client.get("/api/auth/me", headers=_auth(token))
    assert response.status_code == 404
