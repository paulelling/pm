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


def _register_and_token(username: str = "alice", password: str = "secret123") -> str:
    client.post("/api/auth/register", json={"username": username, "password": password})
    resp = client.post("/api/auth/login", json={"username": username, "password": password})
    return resp.json()["token"]


def _auth(token: str) -> dict:
    return {"Authorization": f"Bearer {token}"}


def _create_board(token: str, title: str = "My Board") -> str:
    resp = client.post(
        "/api/boards",
        json={"title": title},
        headers=_auth(token),
    )
    assert resp.status_code == 201
    return resp.json()["id"]


# ── Auth required ─────────────────────────────────────────────────────────────

def test_list_boards_requires_auth():
    assert client.get("/api/boards").status_code in (401, 403)


def test_create_board_requires_auth():
    assert client.post("/api/boards", json={"title": "X"}).status_code in (401, 403)


# ── List boards ───────────────────────────────────────────────────────────────

def test_list_boards_empty_for_new_user():
    token = _register_and_token()
    response = client.get("/api/boards", headers=_auth(token))
    assert response.status_code == 200
    assert response.json()["boards"] == []


def test_list_boards_returns_created_boards():
    token = _register_and_token()
    _create_board(token, "Alpha")
    _create_board(token, "Beta")

    response = client.get("/api/boards", headers=_auth(token))
    titles = [b["title"] for b in response.json()["boards"]]
    assert "Alpha" in titles
    assert "Beta" in titles


def test_list_boards_isolates_users():
    token_a = _register_and_token("alice")
    token_b = _register_and_token("bob")

    _create_board(token_a, "Alice Board")
    _create_board(token_b, "Bob Board")

    boards_a = [b["title"] for b in client.get("/api/boards", headers=_auth(token_a)).json()["boards"]]
    boards_b = [b["title"] for b in client.get("/api/boards", headers=_auth(token_b)).json()["boards"]]

    assert "Alice Board" in boards_a
    assert "Bob Board" not in boards_a
    assert "Bob Board" in boards_b
    assert "Alice Board" not in boards_b


def test_list_boards_includes_card_count():
    token = _register_and_token()
    board_id = _create_board(token)

    board = client.get(f"/api/boards/{board_id}", headers=_auth(token)).json()["board"]
    col_id = board["columns"][0]["id"]

    client.put(
        f"/api/boards/{board_id}",
        json={
            "columns": board["columns"],
            "cards": [
                {"id": "c1", "column_id": col_id, "title": "Card 1", "details": ""},
                {"id": "c2", "column_id": col_id, "title": "Card 2", "details": ""},
            ],
        },
        headers=_auth(token),
    )

    boards = client.get("/api/boards", headers=_auth(token)).json()["boards"]
    assert boards[0]["card_count"] == 2


# ── Create board ──────────────────────────────────────────────────────────────

def test_create_board_returns_id_and_title():
    token = _register_and_token()
    resp = client.post(
        "/api/boards",
        json={"title": "Sprint 1", "description": "First sprint"},
        headers=_auth(token),
    )
    assert resp.status_code == 201
    assert resp.json()["title"] == "Sprint 1"
    assert "id" in resp.json()


def test_create_board_creates_default_columns():
    token = _register_and_token()
    board_id = _create_board(token)

    board = client.get(f"/api/boards/{board_id}", headers=_auth(token)).json()["board"]
    assert len(board["columns"]) == 4


def test_create_board_rejects_empty_title():
    token = _register_and_token()
    resp = client.post("/api/boards", json={"title": "   "}, headers=_auth(token))
    assert resp.status_code == 422


# ── Get board ─────────────────────────────────────────────────────────────────

def test_get_board_returns_full_data():
    token = _register_and_token()
    board_id = _create_board(token, "Q1 Planning")

    response = client.get(f"/api/boards/{board_id}", headers=_auth(token))
    assert response.status_code == 200
    board = response.json()["board"]
    assert board["title"] == "Q1 Planning"
    assert "columns" in board
    assert "cards" in board


def test_get_board_returns_404_for_unknown():
    token = _register_and_token()
    response = client.get("/api/boards/nonexistent-id", headers=_auth(token))
    assert response.status_code == 404


def test_get_board_returns_403_for_other_user():
    token_a = _register_and_token("alice")
    token_b = _register_and_token("bob")
    board_id = _create_board(token_a)

    response = client.get(f"/api/boards/{board_id}", headers=_auth(token_b))
    assert response.status_code == 403


# ── Save board ────────────────────────────────────────────────────────────────

def test_put_board_persists_columns_and_cards():
    token = _register_and_token()
    board_id = _create_board(token)

    payload = {
        "columns": [{"id": "col-1", "title": "Backlog"}, {"id": "col-2", "title": "Done"}],
        "cards": [
            {"id": "card-1", "column_id": "col-1", "title": "Draft", "details": "Some work"},
        ],
    }
    put_resp = client.put(f"/api/boards/{board_id}", json=payload, headers=_auth(token))
    assert put_resp.status_code == 200

    board = client.get(f"/api/boards/{board_id}", headers=_auth(token)).json()["board"]
    assert board["columns"][0]["title"] == "Backlog"
    assert board["cards"][0]["title"] == "Draft"


def test_put_board_persists_enhanced_card_fields():
    token = _register_and_token()
    board_id = _create_board(token)

    payload = {
        "columns": [{"id": "col-1", "title": "Backlog"}],
        "cards": [
            {
                "id": "card-1",
                "column_id": "col-1",
                "title": "Feature",
                "details": "Details",
                "due_date": "2025-12-31",
                "priority": "high",
                "labels": ["frontend", "urgent"],
            }
        ],
    }
    client.put(f"/api/boards/{board_id}", json=payload, headers=_auth(token))

    board = client.get(f"/api/boards/{board_id}", headers=_auth(token)).json()["board"]
    card = board["cards"][0]
    assert card["due_date"] == "2025-12-31"
    assert card["priority"] == "high"
    assert card["labels"] == ["frontend", "urgent"]


def test_put_board_rejects_invalid_priority():
    token = _register_and_token()
    board_id = _create_board(token)

    payload = {
        "columns": [{"id": "col-1", "title": "Backlog"}],
        "cards": [
            {
                "id": "card-1",
                "column_id": "col-1",
                "title": "Card",
                "details": "",
                "priority": "critical",
            }
        ],
    }
    resp = client.put(f"/api/boards/{board_id}", json=payload, headers=_auth(token))
    assert resp.status_code == 422


def test_put_board_rejects_access_by_other_user():
    token_a = _register_and_token("alice")
    token_b = _register_and_token("bob")
    board_id = _create_board(token_a)

    resp = client.put(
        f"/api/boards/{board_id}",
        json={"columns": [], "cards": []},
        headers=_auth(token_b),
    )
    assert resp.status_code == 403


# ── Update board metadata ─────────────────────────────────────────────────────

def test_patch_board_updates_title():
    token = _register_and_token()
    board_id = _create_board(token, "Old Title")

    client.patch(
        f"/api/boards/{board_id}",
        json={"title": "New Title"},
        headers=_auth(token),
    )

    board = client.get(f"/api/boards/{board_id}", headers=_auth(token)).json()["board"]
    assert board["title"] == "New Title"


def test_patch_board_updates_description():
    token = _register_and_token()
    board_id = _create_board(token)

    client.patch(
        f"/api/boards/{board_id}",
        json={"description": "Sprint goals"},
        headers=_auth(token),
    )

    board = client.get(f"/api/boards/{board_id}", headers=_auth(token)).json()["board"]
    assert board["description"] == "Sprint goals"


def test_patch_board_rejects_empty_title():
    token = _register_and_token()
    board_id = _create_board(token)

    resp = client.patch(
        f"/api/boards/{board_id}", json={"title": "  "}, headers=_auth(token)
    )
    assert resp.status_code == 422


def test_patch_board_rejects_other_user():
    token_a = _register_and_token("alice")
    token_b = _register_and_token("bob")
    board_id = _create_board(token_a)

    resp = client.patch(
        f"/api/boards/{board_id}", json={"title": "Hacked"}, headers=_auth(token_b)
    )
    assert resp.status_code == 403


# ── Delete board ──────────────────────────────────────────────────────────────

def test_delete_board_removes_it():
    token = _register_and_token()
    board_id = _create_board(token)

    del_resp = client.delete(f"/api/boards/{board_id}", headers=_auth(token))
    assert del_resp.status_code == 204

    get_resp = client.get(f"/api/boards/{board_id}", headers=_auth(token))
    assert get_resp.status_code == 404


def test_delete_board_rejects_other_user():
    token_a = _register_and_token("alice")
    token_b = _register_and_token("bob")
    board_id = _create_board(token_a)

    resp = client.delete(f"/api/boards/{board_id}", headers=_auth(token_b))
    assert resp.status_code == 403


# ── Error paths ───────────────────────────────────────────────────────────────

def test_delete_board_returns_404_for_unknown():
    token = _register_and_token()
    resp = client.delete("/api/boards/nonexistent", headers=_auth(token))
    assert resp.status_code == 404


def test_patch_board_returns_404_for_unknown():
    token = _register_and_token()
    resp = client.patch("/api/boards/nonexistent", json={"title": "X"}, headers=_auth(token))
    assert resp.status_code == 404


def test_put_board_returns_404_for_unknown():
    token = _register_and_token()
    resp = client.put(
        "/api/boards/nonexistent",
        json={"columns": [], "cards": []},
        headers=_auth(token),
    )
    assert resp.status_code == 404


def test_get_board_persists_bad_labels_as_empty_list(monkeypatch, tmp_path):
    import app.database as db
    db_file = tmp_path / "labels_test.db"
    monkeypatch.setattr(db, "DB_PATH", db_file)
    db.init_db()

    token = _register_and_token()
    board_id = _create_board(token)

    board = client.get(f"/api/boards/{board_id}", headers=_auth(token)).json()["board"]
    col_id = board["columns"][0]["id"]

    client.put(
        f"/api/boards/{board_id}",
        json={
            "columns": board["columns"],
            "cards": [{"id": "c1", "column_id": col_id, "title": "T", "details": ""}],
        },
        headers=_auth(token),
    )

    conn = db.get_write_connection()
    conn.execute("UPDATE cards SET labels = 'not-valid-json' WHERE id = 'c1'")
    conn.commit()
    conn.close()

    board = client.get(f"/api/boards/{board_id}", headers=_auth(token)).json()["board"]
    assert board["cards"][0]["labels"] == []
