import json
import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import JSONResponse

from app.auth import verify_token
from app.database import get_connection, get_write_connection
from app.models import BoardDataPayload, CreateBoardPayload, UpdateBoardPayload

router = APIRouter(prefix="/api/boards")

_DEFAULT_COLUMNS = [
    {"title": "Backlog"},
    {"title": "In Progress"},
    {"title": "Review"},
    {"title": "Done"},
]


def _serialize_card(card: dict) -> dict:
    try:
        labels = json.loads(card["labels"] or "[]")
    except (json.JSONDecodeError, TypeError):
        labels = []
    return {
        "id": card["id"],
        "column_id": card["column_id"],
        "title": card["title"],
        "details": card["details"],
        "position": card["position"],
        "due_date": card["due_date"],
        "priority": card["priority"],
        "labels": labels,
    }


def _assert_board_owner(connection, board_id: str, user_id: str) -> dict:
    row = connection.execute(
        "SELECT id, user_id, title, description, created_at FROM boards WHERE id = ?",
        (board_id,),
    ).fetchone()
    if row is None:
        raise HTTPException(status_code=404, detail="Board not found")
    if row["user_id"] != user_id:
        raise HTTPException(status_code=403, detail="Access denied")
    return dict(row)


# ── List all boards ───────────────────────────────────────────────────────────

@router.get("")
def list_boards(user: Annotated[dict, Depends(verify_token)]):
    with get_connection() as connection:
        rows = connection.execute(
            """
            SELECT b.id, b.title, b.description, b.created_at,
                   COUNT(c.id) AS card_count
            FROM boards b
            LEFT JOIN cards c ON c.board_id = b.id
            WHERE b.user_id = ?
            GROUP BY b.id
            ORDER BY b.created_at
            """,
            (user["user_id"],),
        ).fetchall()

    return JSONResponse(
        {
            "boards": [
                {
                    "id": row["id"],
                    "title": row["title"],
                    "description": row["description"],
                    "created_at": row["created_at"],
                    "card_count": row["card_count"],
                }
                for row in rows
            ]
        }
    )


# ── Create board ──────────────────────────────────────────────────────────────

@router.post("", status_code=201)
def create_board(
    payload: CreateBoardPayload,
    user: Annotated[dict, Depends(verify_token)],
):
    board_id = str(uuid.uuid4())

    connection = get_write_connection()
    try:
        connection.execute(
            "INSERT INTO boards (id, user_id, title, description, created_at) VALUES (?, ?, ?, ?, datetime('now'))",
            (board_id, user["user_id"], payload.title, payload.description),
        )
        for i, col in enumerate(_DEFAULT_COLUMNS):
            connection.execute(
                "INSERT INTO board_columns (id, board_id, title, position) VALUES (?, ?, ?, ?)",
                (str(uuid.uuid4()), board_id, col["title"], i),
            )
        connection.commit()
    except Exception:
        connection.rollback()
        raise
    finally:
        connection.close()

    return JSONResponse(
        {"id": board_id, "title": payload.title, "description": payload.description},
        status_code=201,
    )


# ── Get board data ────────────────────────────────────────────────────────────

@router.get("/{board_id}")
def get_board(
    board_id: str,
    user: Annotated[dict, Depends(verify_token)],
):
    with get_connection() as connection:
        board = _assert_board_owner(connection, board_id, user["user_id"])
        columns = connection.execute(
            "SELECT id, title, position FROM board_columns WHERE board_id = ? ORDER BY position",
            (board_id,),
        ).fetchall()
        cards = connection.execute(
            "SELECT id, column_id, title, details, position, due_date, priority, labels "
            "FROM cards WHERE board_id = ? ORDER BY position",
            (board_id,),
        ).fetchall()

    return JSONResponse(
        {
            "board": {
                "id": board["id"],
                "title": board["title"],
                "description": board["description"],
                "created_at": board["created_at"],
                "columns": [
                    {"id": c["id"], "title": c["title"], "position": c["position"]}
                    for c in columns
                ],
                "cards": [_serialize_card(dict(c)) for c in cards],
            }
        }
    )


# ── Save board data (full replace) ────────────────────────────────────────────

@router.put("/{board_id}")
def save_board(
    board_id: str,
    payload: BoardDataPayload,
    user: Annotated[dict, Depends(verify_token)],
):
    connection = get_write_connection()
    try:
        _assert_board_owner(connection, board_id, user["user_id"])

        connection.execute("DELETE FROM cards WHERE board_id = ?", (board_id,))
        connection.execute("DELETE FROM board_columns WHERE board_id = ?", (board_id,))

        for position, column in enumerate(payload.columns):
            connection.execute(
                "INSERT INTO board_columns (id, board_id, title, position) VALUES (?, ?, ?, ?)",
                (column.id, board_id, column.title, position),
            )

        for position, card in enumerate(payload.cards):
            connection.execute(
                "INSERT INTO cards (id, board_id, column_id, title, details, position, "
                "due_date, priority, labels, created_at, updated_at) "
                "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'), datetime('now'))",
                (
                    card.id,
                    board_id,
                    card.column_id,
                    card.title,
                    card.details,
                    position,
                    card.due_date,
                    card.priority,
                    json.dumps(card.labels),
                ),
            )

        connection.commit()
    except Exception:
        connection.rollback()
        raise
    finally:
        connection.close()

    return JSONResponse({"status": "ok"})


# ── Update board metadata ─────────────────────────────────────────────────────

@router.patch("/{board_id}")
def update_board(
    board_id: str,
    payload: UpdateBoardPayload,
    user: Annotated[dict, Depends(verify_token)],
):
    connection = get_write_connection()
    try:
        _assert_board_owner(connection, board_id, user["user_id"])

        if payload.title is not None:
            title = payload.title.strip()
            if not title:
                raise HTTPException(status_code=422, detail="Title cannot be empty")
            connection.execute(
                "UPDATE boards SET title = ? WHERE id = ?", (title, board_id)
            )
        if payload.description is not None:
            connection.execute(
                "UPDATE boards SET description = ? WHERE id = ?",
                (payload.description, board_id),
            )

        connection.commit()
    except Exception:
        connection.rollback()
        raise
    finally:
        connection.close()

    return JSONResponse({"status": "ok"})


# ── Delete board ──────────────────────────────────────────────────────────────

@router.delete("/{board_id}", status_code=204)
def delete_board(
    board_id: str,
    user: Annotated[dict, Depends(verify_token)],
):
    connection = get_write_connection()
    try:
        _assert_board_owner(connection, board_id, user["user_id"])
        connection.execute("DELETE FROM boards WHERE id = ?", (board_id,))
        connection.commit()
    except Exception:
        connection.rollback()
        raise
    finally:
        connection.close()
