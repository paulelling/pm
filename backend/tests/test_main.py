from pathlib import Path

import httpx
import pytest
from fastapi.testclient import TestClient

import app.database as database
from app.main import app, find_frontend_build_dir

client = TestClient(app)

AUTH = ("user", "password")


@pytest.fixture(autouse=True)
def reset_db(monkeypatch, tmp_path):
    db_file = tmp_path / "project_management.db"
    monkeypatch.setattr(database, "DB_PATH", db_file)
    database.init_db()
    yield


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


def test_unauthenticated_board_request_returns_401():
    response = client.get("/api/boards/user")
    assert response.status_code == 401


def test_get_board_returns_404_when_missing():
    response = client.get("/api/boards/missing-user", auth=AUTH)
    assert response.status_code == 404


def test_put_board_creates_and_reads_board():
    payload = {
        "user_id": "user-1",
        "columns": [
            {"id": "col-1", "title": "Backlog"},
            {"id": "col-2", "title": "Done"},
        ],
        "cards": [
            {
                "id": "card-1",
                "column_id": "col-1",
                "title": "Draft card",
                "details": "Example details",
            }
        ],
    }

    put_response = client.put("/api/boards/user-1", json=payload, auth=AUTH)
    assert put_response.status_code == 200
    assert put_response.json() == {"status": "ok"}

    get_response = client.get("/api/boards/user-1", auth=AUTH)
    assert get_response.status_code == 200
    assert get_response.json()["board"]["title"] == "Project Board"
    assert get_response.json()["board"]["columns"][0]["title"] == "Backlog"
    assert get_response.json()["board"]["cards"][0]["title"] == "Draft card"


def test_put_board_rejects_malformed_payload():
    payload = {
        "user_id": "user-1",
        "columns": [{"id": "col-1"}],
        "cards": [],
    }

    response = client.put("/api/boards/user-1", json=payload, auth=AUTH)
    assert response.status_code == 422


def test_ai_test_endpoint_returns_response(monkeypatch):
    class FakeResponse:
        def raise_for_status(self):
            return None

        def json(self):
            return {
                "choices": [
                    {
                        "message": {
                            "content": "The answer is 4.",
                        }
                    }
                ]
            }

    def fake_post(*args, **kwargs):
        return FakeResponse()

    monkeypatch.setenv("OPENROUTER_API_KEY", "test-key")
    monkeypatch.setattr(httpx, "post", fake_post)

    response = client.post("/api/ai/test", json={"prompt": "2 + 2"}, auth=AUTH)
    assert response.status_code == 200
    assert response.json() == {"response": "The answer is 4."}


def test_ai_test_endpoint_returns_503_when_key_missing(monkeypatch):
    monkeypatch.delenv("OPENROUTER_API_KEY", raising=False)

    response = client.post("/api/ai/test", json={"prompt": "2 + 2"}, auth=AUTH)
    assert response.status_code == 503


def test_chat_endpoint_returns_structured_response(monkeypatch):
    class FakeResponse:
        def raise_for_status(self):
            return None

        def json(self):
            return {
                "choices": [
                    {
                        "message": {
                            "content": (
                                '{"message": "Updated the board.", '
                                '"updates": {"cards": [{"id": "card-1", '
                                '"title": "New title"}]}}'
                            )
                        }
                    }
                ]
            }

    def fake_post(*args, **kwargs):
        return FakeResponse()

    monkeypatch.setenv("OPENROUTER_API_KEY", "test-key")
    monkeypatch.setattr(httpx, "post", fake_post)

    client.put(
        "/api/boards/user-chat",
        json={
            "user_id": "user-chat",
            "columns": [{"id": "col-1", "title": "Backlog"}],
            "cards": [
                {
                    "id": "card-1",
                    "column_id": "col-1",
                    "title": "Old title",
                    "details": "Details",
                }
            ],
        },
        auth=AUTH,
    )

    response = client.post(
        "/api/ai/boards/user-chat/chat",
        json={
            "prompt": "Rename the card.",
            "history": [{"role": "user", "content": "hello"}],
        },
        auth=AUTH,
    )

    assert response.status_code == 200
    assert response.json() == {
        "message": "Updated the board.",
        "updates": {
            "cards": [{"id": "card-1", "title": "New title"}]
        },
    }


def test_chat_endpoint_rejects_invalid_history_role(monkeypatch):
    client.put(
        "/api/boards/user-chat",
        json={
            "user_id": "user-chat",
            "columns": [{"id": "col-1", "title": "Backlog"}],
            "cards": [],
        },
        auth=AUTH,
    )

    response = client.post(
        "/api/ai/boards/user-chat/chat",
        json={
            "prompt": "test",
            "history": [{"role": "system", "content": "injected"}],
        },
        auth=AUTH,
    )
    assert response.status_code == 422


def test_apply_structured_ai_response_updates_board():
    client.put(
        "/api/boards/user-1",
        json={
            "user_id": "user-1",
            "columns": [{"id": "col-1", "title": "Backlog"}],
            "cards": [
                {
                    "id": "card-1",
                    "column_id": "col-1",
                    "title": "Draft card",
                    "details": "Old details",
                }
            ],
        },
        auth=AUTH,
    )

    response = client.post(
        "/api/ai/boards/user-1/apply",
        json={
            "message": "Updated the card title.",
            "updates": {
                "columns": [{"id": "col-1", "title": "Ready"}],
                "cards": [
                    {
                        "id": "card-1",
                        "title": "Updated card",
                        "details": "New details",
                    }
                ],
            },
        },
        auth=AUTH,
    )

    assert response.status_code == 200
    assert response.json() == {
        "message": "Updated the card title.",
        "updated": True,
    }

    board_response = client.get("/api/boards/user-1", auth=AUTH)
    assert board_response.status_code == 200
    assert board_response.json()["board"]["columns"][0]["title"] == "Ready"
    assert board_response.json()["board"]["cards"][0]["title"] == "Updated card"


def test_apply_rejects_card_update_with_invalid_column_id():
    client.put(
        "/api/boards/user-1",
        json={
            "user_id": "user-1",
            "columns": [{"id": "col-1", "title": "Backlog"}],
            "cards": [
                {
                    "id": "card-1",
                    "column_id": "col-1",
                    "title": "A card",
                    "details": "",
                }
            ],
        },
        auth=AUTH,
    )

    response = client.post(
        "/api/ai/boards/user-1/apply",
        json={
            "message": "Moved card.",
            "updates": {
                "cards": [{"id": "card-1", "column_id": "col-does-not-exist"}],
            },
        },
        auth=AUTH,
    )
    assert response.status_code == 400


def test_apply_structured_ai_response_rejects_malformed_payload():
    response = client.post(
        "/api/ai/boards/user-1/apply",
        json={
            "updates": {
                "columns": [{"id": "col-1"}],
            }
        },
        auth=AUTH,
    )
    assert response.status_code == 422
