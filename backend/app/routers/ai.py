import json
import os
from typing import Annotated

import httpx
from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import JSONResponse

from app.auth import verify_token
from app.database import get_connection, get_write_connection
from app.models import (
    AIRequestPayload,
    AIUpdatesPayload,
    AIChatRequestPayload,
    StructuredAIResponsePayload,
)

router = APIRouter()

_OPENROUTER_URL = "https://openrouter.ai/api/v1/chat/completions"
_OPENROUTER_HEADERS = {
    "Content-Type": "application/json",
    "HTTP-Referer": "http://localhost",
    "X-Title": "Project Management MVP",
}
_MODEL = "openai/gpt-oss-120b"


def apply_ai_updates_to_board(board_data: dict, updates: AIUpdatesPayload) -> dict:
    columns = [dict(column) for column in board_data["columns"]]
    cards = [dict(card) for card in board_data["cards"]]

    if updates.columns:
        for update in updates.columns:
            for column in columns:
                if column["id"] == update.id:
                    if update.title is not None:
                        column["title"] = update.title
                    break

    valid_column_ids = {column["id"] for column in columns}

    if updates.cards:
        for update in updates.cards:
            if update.column_id is not None and update.column_id not in valid_column_ids:
                raise HTTPException(
                    status_code=400,
                    detail=f"column_id '{update.column_id}' does not exist on this board",
                )
            for card in cards:
                if card["id"] == update.id:
                    if update.column_id is not None:
                        card["column_id"] = update.column_id
                    if update.title is not None:
                        card["title"] = update.title
                    if update.details is not None:
                        card["details"] = update.details
                    if update.due_date is not None:
                        card["due_date"] = update.due_date
                    if update.priority is not None:
                        card["priority"] = update.priority
                    if update.labels is not None:
                        card["labels"] = update.labels
                    break

    return {"columns": columns, "cards": cards}


def _fetch_board(board_id: str, user_id: str) -> dict:
    with get_connection() as connection:
        board_row = connection.execute(
            "SELECT id, title, user_id FROM boards WHERE id = ?",
            (board_id,),
        ).fetchone()

        if board_row is None:
            raise HTTPException(status_code=404, detail="Board not found")
        if board_row["user_id"] != user_id:
            raise HTTPException(status_code=403, detail="Access denied")

        columns = connection.execute(
            "SELECT id, title, position FROM board_columns WHERE board_id = ? ORDER BY position",
            (board_id,),
        ).fetchall()
        cards = connection.execute(
            "SELECT id, column_id, title, details, position, due_date, priority, labels "
            "FROM cards WHERE board_id = ? ORDER BY position",
            (board_id,),
        ).fetchall()

    return {
        "id": board_id,
        "title": board_row["title"],
        "columns": [
            {"id": c["id"], "title": c["title"], "position": c["position"]} for c in columns
        ],
        "cards": [
            {
                "id": c["id"],
                "column_id": c["column_id"],
                "title": c["title"],
                "details": c["details"],
                "position": c["position"],
                "due_date": c["due_date"],
                "priority": c["priority"],
                "labels": json.loads(c["labels"] or "[]"),
            }
            for c in cards
        ],
    }


def _persist_board(board_id: str, updated_board: dict) -> None:
    connection = get_write_connection()
    try:
        connection.execute("DELETE FROM cards WHERE board_id = ?", (board_id,))
        connection.execute("DELETE FROM board_columns WHERE board_id = ?", (board_id,))

        for position, column in enumerate(updated_board["columns"]):
            connection.execute(
                "INSERT INTO board_columns (id, board_id, title, position) VALUES (?, ?, ?, ?)",
                (column["id"], board_id, column["title"], position),
            )

        for position, card in enumerate(updated_board["cards"]):
            connection.execute(
                "INSERT INTO cards (id, board_id, column_id, title, details, position, "
                "due_date, priority, labels, created_at, updated_at) "
                "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'), datetime('now'))",
                (
                    card["id"],
                    board_id,
                    card["column_id"],
                    card["title"],
                    card.get("details", ""),
                    position,
                    card.get("due_date"),
                    card.get("priority"),
                    json.dumps(card.get("labels", [])),
                ),
            )
        connection.commit()
    except Exception:
        connection.rollback()
        raise
    finally:
        connection.close()


@router.post("/api/ai/test")
def run_ai_test(
    payload: AIRequestPayload,
    _: Annotated[dict, Depends(verify_token)],
):
    api_key = os.getenv("OPENROUTER_API_KEY")
    if not api_key:
        raise HTTPException(status_code=503, detail="OpenRouter API key is not configured")

    try:
        response = httpx.post(
            _OPENROUTER_URL,
            headers={"Authorization": f"Bearer {api_key}", **_OPENROUTER_HEADERS},
            json={
                "model": _MODEL,
                "messages": [{"role": "user", "content": payload.prompt}],
                "temperature": 0.1,
            },
            timeout=30.0,
        )
        response.raise_for_status()
        data = response.json()
        message = data.get("choices", [{}])[0].get("message", {}).get("content")

        if not isinstance(message, str) or not message.strip():
            raise HTTPException(status_code=503, detail="Invalid AI response")

        return JSONResponse({"response": message.strip()})
    except httpx.HTTPError as exc:
        raise HTTPException(status_code=503, detail="Failed to reach AI provider") from exc
    except (KeyError, IndexError, TypeError, ValueError):
        raise HTTPException(status_code=503, detail="Invalid AI response")


@router.post("/api/ai/boards/{board_id}/apply")
def apply_structured_ai_response(
    board_id: str,
    payload: StructuredAIResponsePayload,
    user: Annotated[dict, Depends(verify_token)],
):
    board_data = _fetch_board(board_id, user["user_id"])

    if payload.updates is not None:
        updated_board = apply_ai_updates_to_board(board_data, payload.updates)
        _persist_board(board_id, updated_board)

    return JSONResponse(
        {
            "message": payload.message,
            "updated": payload.updates is not None,
        }
    )


@router.post("/api/ai/boards/{board_id}/chat")
def chat_with_ai(
    board_id: str,
    payload: AIChatRequestPayload,
    user: Annotated[dict, Depends(verify_token)],
):
    board_data = _fetch_board(board_id, user["user_id"])

    api_key = os.getenv("OPENROUTER_API_KEY")
    if not api_key:
        raise HTTPException(status_code=503, detail="OpenRouter API key is not configured")

    history_messages = [
        {"role": msg.role, "content": msg.content}
        for msg in (payload.history or [])
    ]

    messages = [
        {
            "role": "system",
            "content": (
                "You are a helpful assistant for a project management board. "
                "Respond with valid JSON in this exact shape: "
                '{"message": "...", "updates": {"columns": [], "cards": []}}'
                " The updates object is optional. "
                "Cards may optionally have due_date (ISO date string), priority (low/medium/high), "
                "and labels (array of strings). "
                "Only use ids that exist in the provided board."
            ),
        },
        *history_messages,
        {
            "role": "user",
            "content": json.dumps({"board": board_data, "user_message": payload.prompt}),
        },
    ]

    try:
        response = httpx.post(
            _OPENROUTER_URL,
            headers={"Authorization": f"Bearer {api_key}", **_OPENROUTER_HEADERS},
            json={"model": _MODEL, "messages": messages, "temperature": 0.1},
            timeout=30.0,
        )
        response.raise_for_status()
        data = response.json()
        content = data.get("choices", [{}])[0].get("message", {}).get("content")

        if not isinstance(content, str) or not content.strip():
            raise HTTPException(status_code=503, detail="Invalid AI response")

        parsed = json.loads(content)
        structured = StructuredAIResponsePayload.model_validate(parsed)
        return JSONResponse(
            {
                "message": structured.message,
                "updates": (
                    structured.updates.model_dump(exclude_none=True)
                    if structured.updates
                    else None
                ),
            }
        )
    except (json.JSONDecodeError, ValueError):
        raise HTTPException(status_code=503, detail="Invalid AI response")
    except httpx.HTTPError as exc:
        raise HTTPException(status_code=503, detail="Failed to reach AI provider") from exc
