from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import JSONResponse

from app.auth import verify_credentials
from app.database import get_connection, get_write_connection
from app.models import BoardPayload

router = APIRouter()


@router.get("/api/boards/{user_id}")
def get_board(
    user_id: str,
    _: Annotated[str, Depends(verify_credentials)],
):
    with get_connection() as connection:
        board_row = connection.execute(
            "SELECT id, title FROM boards WHERE user_id = ?",
            (user_id,),
        ).fetchone()

        if board_row is None:
            raise HTTPException(status_code=404, detail="Board not found")

        board_id = board_row["id"]

        columns = connection.execute(
            "SELECT id, title, position FROM board_columns WHERE board_id = ? ORDER BY position",
            (board_id,),
        ).fetchall()

        cards = connection.execute(
            "SELECT id, column_id, title, details, position FROM cards WHERE board_id = ? ORDER BY position",
            (board_id,),
        ).fetchall()

    return JSONResponse(
        {
            "board": {
                "id": board_id,
                "title": board_row["title"],
                "columns": [
                    {
                        "id": column["id"],
                        "title": column["title"],
                        "position": column["position"],
                    }
                    for column in columns
                ],
                "cards": [
                    {
                        "id": card["id"],
                        "column_id": card["column_id"],
                        "title": card["title"],
                        "details": card["details"],
                        "position": card["position"],
                    }
                    for card in cards
                ],
            }
        }
    )


@router.put("/api/boards/{user_id}")
def save_board(
    user_id: str,
    payload: BoardPayload,
    _: Annotated[str, Depends(verify_credentials)],
):
    if payload.user_id != user_id:
        raise HTTPException(status_code=400, detail="User mismatch")

    # BEGIN IMMEDIATE acquires the write lock upfront, preventing concurrent-write races.
    connection = get_write_connection()
    try:
        board_row = connection.execute(
            "SELECT id FROM boards WHERE user_id = ?",
            (user_id,),
        ).fetchone()

        if board_row is None:
            connection.execute(
                "INSERT OR IGNORE INTO users (id, username, password_hash, created_at) "
                "VALUES (?, ?, '', datetime('now'))",
                (user_id, user_id),
            )
            board_id = f"board-{user_id}"
            connection.execute(
                "INSERT INTO boards (id, user_id, title, created_at) VALUES (?, ?, ?, datetime('now'))",
                (board_id, user_id, "Project Board"),
            )
        else:
            board_id = board_row["id"]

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
                "created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, datetime('now'), datetime('now'))",
                (card.id, board_id, card.column_id, card.title, card.details, position),
            )

        connection.commit()
    except Exception:
        connection.rollback()
        raise
    finally:
        connection.close()

    return JSONResponse({"status": "ok"})
