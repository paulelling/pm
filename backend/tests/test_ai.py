import httpx
import pytest
from fastapi.testclient import TestClient

import app.database as database
from app.main import app

client = TestClient(app)


@pytest.fixture(autouse=True)
def reset_db(monkeypatch, tmp_path):
    db_file = tmp_path / "project_management.db"
    monkeypatch.setattr(database, "DB_PATH", db_file)
    database.init_db()
    yield


def _register_and_token(username: str = "alice") -> str:
    client.post("/api/auth/register", json={"username": username, "password": "secret123"})
    resp = client.post("/api/auth/login", json={"username": username, "password": "secret123"})
    return resp.json()["token"]


def _auth(token: str) -> dict:
    return {"Authorization": f"Bearer {token}"}


def _make_board(token: str) -> tuple[str, str]:
    board_resp = client.post("/api/boards", json={"title": "Test"}, headers=_auth(token))
    board_id = board_resp.json()["id"]
    board = client.get(f"/api/boards/{board_id}", headers=_auth(token)).json()["board"]
    col_id = board["columns"][0]["id"]

    client.put(
        f"/api/boards/{board_id}",
        json={
            "columns": [{"id": col_id, "title": "Backlog"}],
            "cards": [{"id": "card-1", "column_id": col_id, "title": "Draft", "details": ""}],
        },
        headers=_auth(token),
    )
    return board_id, col_id


class _FakeResponse:
    def __init__(self, content: str):
        self._content = content

    def raise_for_status(self):
        return None

    def json(self):
        return {"choices": [{"message": {"content": self._content}}]}


# ── AI test endpoint ──────────────────────────────────────────────────────────

def test_ai_test_endpoint_returns_response(monkeypatch):
    def fake_post(*args, **kwargs):
        return _FakeResponse("The answer is 4.")

    monkeypatch.setenv("OPENROUTER_API_KEY", "test-key")
    monkeypatch.setattr(httpx, "post", fake_post)

    token = _register_and_token()
    response = client.post("/api/ai/test", json={"prompt": "2 + 2"}, headers=_auth(token))
    assert response.status_code == 200
    assert response.json() == {"response": "The answer is 4."}


def test_ai_test_endpoint_returns_503_when_key_missing(monkeypatch):
    monkeypatch.delenv("OPENROUTER_API_KEY", raising=False)
    token = _register_and_token()
    response = client.post("/api/ai/test", json={"prompt": "2 + 2"}, headers=_auth(token))
    assert response.status_code == 503


def test_ai_test_requires_auth():
    response = client.post("/api/ai/test", json={"prompt": "2 + 2"})
    assert response.status_code in (401, 403)


# ── Chat endpoint ─────────────────────────────────────────────────────────────

def test_chat_endpoint_returns_structured_response(monkeypatch):
    def fake_post(*args, **kwargs):
        return _FakeResponse(
            '{"message": "Updated the board.", '
            '"updates": {"cards": [{"id": "card-1", "title": "New title"}]}}'
        )

    monkeypatch.setenv("OPENROUTER_API_KEY", "test-key")
    monkeypatch.setattr(httpx, "post", fake_post)

    token = _register_and_token()
    board_id, _ = _make_board(token)

    response = client.post(
        f"/api/ai/boards/{board_id}/chat",
        json={"prompt": "Rename the card.", "history": [{"role": "user", "content": "hello"}]},
        headers=_auth(token),
    )

    assert response.status_code == 200
    assert response.json() == {
        "message": "Updated the board.",
        "updates": {"cards": [{"id": "card-1", "title": "New title"}]},
    }


def test_chat_rejects_invalid_history_role():
    token = _register_and_token()
    board_id, _ = _make_board(token)

    response = client.post(
        f"/api/ai/boards/{board_id}/chat",
        json={"prompt": "test", "history": [{"role": "system", "content": "injected"}]},
        headers=_auth(token),
    )
    assert response.status_code == 422


def test_chat_returns_403_for_other_users_board():
    token_a = _register_and_token("alice")
    token_b = _register_and_token("bob")
    board_id, _ = _make_board(token_a)

    response = client.post(
        f"/api/ai/boards/{board_id}/chat",
        json={"prompt": "test"},
        headers=_auth(token_b),
    )
    assert response.status_code == 403


# ── Apply endpoint ────────────────────────────────────────────────────────────

def test_apply_updates_board():
    token = _register_and_token()
    board_id, col_id = _make_board(token)

    response = client.post(
        f"/api/ai/boards/{board_id}/apply",
        json={
            "message": "Updated.",
            "updates": {
                "cards": [{"id": "card-1", "title": "Updated card", "details": "New details"}],
            },
        },
        headers=_auth(token),
    )
    assert response.status_code == 200
    assert response.json() == {"message": "Updated.", "updated": True}

    board = client.get(f"/api/boards/{board_id}", headers=_auth(token)).json()["board"]
    assert board["cards"][0]["title"] == "Updated card"


def test_apply_rejects_invalid_column_id():
    token = _register_and_token()
    board_id, _ = _make_board(token)

    response = client.post(
        f"/api/ai/boards/{board_id}/apply",
        json={
            "message": "Moved.",
            "updates": {"cards": [{"id": "card-1", "column_id": "col-does-not-exist"}]},
        },
        headers=_auth(token),
    )
    assert response.status_code == 400


def test_apply_rejects_other_users_board():
    token_a = _register_and_token("alice")
    token_b = _register_and_token("bob")
    board_id, _ = _make_board(token_a)

    response = client.post(
        f"/api/ai/boards/{board_id}/apply",
        json={"message": "X"},
        headers=_auth(token_b),
    )
    assert response.status_code == 403


def test_apply_without_updates_returns_updated_false():
    token = _register_and_token()
    board_id, _ = _make_board(token)

    response = client.post(
        f"/api/ai/boards/{board_id}/apply",
        json={"message": "No changes."},
        headers=_auth(token),
    )
    assert response.status_code == 200
    assert response.json()["updated"] is False


def test_apply_rejects_malformed_payload():
    token = _register_and_token()
    board_id, _ = _make_board(token)

    response = client.post(
        f"/api/ai/boards/{board_id}/apply",
        json={"updates": {"columns": [{"id": "col-1"}]}},
        headers=_auth(token),
    )
    assert response.status_code == 422


def test_apply_updates_column_title():
    token = _register_and_token()
    board_id, col_id = _make_board(token)

    response = client.post(
        f"/api/ai/boards/{board_id}/apply",
        json={
            "message": "Renamed column.",
            "updates": {"columns": [{"id": col_id, "title": "Sprint Backlog"}]},
        },
        headers=_auth(token),
    )
    assert response.status_code == 200

    board = client.get(f"/api/boards/{board_id}", headers=_auth(token)).json()["board"]
    assert board["columns"][0]["title"] == "Sprint Backlog"


def test_apply_moves_card_to_different_column():
    token = _register_and_token()
    board_id, src_col_id = _make_board(token)
    target_col_id = "col-done"

    # Set up board with two columns so there is somewhere to move the card
    client.put(
        f"/api/boards/{board_id}",
        json={
            "columns": [
                {"id": src_col_id, "title": "Backlog"},
                {"id": target_col_id, "title": "Done"},
            ],
            "cards": [{"id": "card-1", "column_id": src_col_id, "title": "Draft", "details": ""}],
        },
        headers=_auth(token),
    )

    response = client.post(
        f"/api/ai/boards/{board_id}/apply",
        json={
            "message": "Moved card.",
            "updates": {"cards": [{"id": "card-1", "column_id": target_col_id}]},
        },
        headers=_auth(token),
    )
    assert response.status_code == 200

    board = client.get(f"/api/boards/{board_id}", headers=_auth(token)).json()["board"]
    assert board["cards"][0]["column_id"] == target_col_id


def test_apply_updates_card_enhanced_fields():
    token = _register_and_token()
    board_id, _ = _make_board(token)

    response = client.post(
        f"/api/ai/boards/{board_id}/apply",
        json={
            "message": "Updated fields.",
            "updates": {
                "cards": [{
                    "id": "card-1",
                    "due_date": "2025-12-31",
                    "priority": "high",
                    "labels": ["urgent", "frontend"],
                }],
            },
        },
        headers=_auth(token),
    )
    assert response.status_code == 200

    board = client.get(f"/api/boards/{board_id}", headers=_auth(token)).json()["board"]
    card = board["cards"][0]
    assert card["due_date"] == "2025-12-31"
    assert card["priority"] == "high"
    assert card["labels"] == ["urgent", "frontend"]


def test_chat_returns_503_when_key_missing(monkeypatch):
    monkeypatch.delenv("OPENROUTER_API_KEY", raising=False)
    token = _register_and_token()
    board_id, _ = _make_board(token)
    response = client.post(
        f"/api/ai/boards/{board_id}/chat",
        json={"prompt": "test"},
        headers=_auth(token),
    )
    assert response.status_code == 503


def test_chat_returns_404_for_nonexistent_board():
    token = _register_and_token()
    response = client.post(
        "/api/ai/boards/does-not-exist/chat",
        json={"prompt": "test"},
        headers=_auth(token),
    )
    assert response.status_code == 404


def test_chat_returns_503_when_ai_returns_invalid_json(monkeypatch):
    class _BadJsonResponse:
        def raise_for_status(self): return None
        def json(self): return {"choices": [{"message": {"content": "not json at all"}}]}

    monkeypatch.setenv("OPENROUTER_API_KEY", "test-key")
    monkeypatch.setattr(httpx, "post", lambda *a, **kw: _BadJsonResponse())

    token = _register_and_token()
    board_id, _ = _make_board(token)
    response = client.post(
        f"/api/ai/boards/{board_id}/chat",
        json={"prompt": "test"},
        headers=_auth(token),
    )
    assert response.status_code == 503


def test_chat_returns_503_on_network_error(monkeypatch):
    def fail(*args, **kwargs):
        raise httpx.ConnectError("unreachable")

    monkeypatch.setenv("OPENROUTER_API_KEY", "test-key")
    monkeypatch.setattr(httpx, "post", fail)

    token = _register_and_token()
    board_id, _ = _make_board(token)
    response = client.post(
        f"/api/ai/boards/{board_id}/chat",
        json={"prompt": "test"},
        headers=_auth(token),
    )
    assert response.status_code == 503


def test_ai_test_returns_503_on_network_error(monkeypatch):
    def fail(*args, **kwargs):
        raise httpx.ConnectError("unreachable")

    monkeypatch.setenv("OPENROUTER_API_KEY", "test-key")
    monkeypatch.setattr(httpx, "post", fail)

    token = _register_and_token()
    response = client.post("/api/ai/test", json={"prompt": "test"}, headers=_auth(token))
    assert response.status_code == 503


def test_ai_test_returns_503_when_ai_returns_empty_content(monkeypatch):
    class _EmptyResponse:
        def raise_for_status(self): return None
        def json(self): return {"choices": [{"message": {"content": "   "}}]}

    monkeypatch.setenv("OPENROUTER_API_KEY", "test-key")
    monkeypatch.setattr(httpx, "post", lambda *a, **kw: _EmptyResponse())

    token = _register_and_token()
    response = client.post("/api/ai/test", json={"prompt": "test"}, headers=_auth(token))
    assert response.status_code == 503


def test_ai_test_returns_503_when_response_json_is_malformed(monkeypatch):
    class _MalformedResponse:
        def raise_for_status(self): return None
        def json(self): raise ValueError("bad json")

    monkeypatch.setenv("OPENROUTER_API_KEY", "test-key")
    monkeypatch.setattr(httpx, "post", lambda *a, **kw: _MalformedResponse())

    token = _register_and_token()
    response = client.post("/api/ai/test", json={"prompt": "test"}, headers=_auth(token))
    assert response.status_code == 503


def test_chat_returns_503_when_ai_returns_empty_content(monkeypatch):
    class _EmptyResponse:
        def raise_for_status(self): return None
        def json(self): return {"choices": [{"message": {"content": ""}}]}

    monkeypatch.setenv("OPENROUTER_API_KEY", "test-key")
    monkeypatch.setattr(httpx, "post", lambda *a, **kw: _EmptyResponse())

    token = _register_and_token()
    board_id, _ = _make_board(token)
    response = client.post(
        f"/api/ai/boards/{board_id}/chat",
        json={"prompt": "test"},
        headers=_auth(token),
    )
    assert response.status_code == 503
