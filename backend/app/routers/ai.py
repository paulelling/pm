import json
import os
from typing import Annotated

import httpx
from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import JSONResponse

from app.auth import verify_credentials
from app.database import get_connection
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
            for index, column in enumerate(columns):
                if column["id"] == update.id:
                    if update.title is not None:
                        column["title"] = update.title
                    columns[index] = column
                    break

    valid_column_ids = {column["id"] for column in columns}

    if updates.cards:
        for update in updates.cards:
            if update.column_id is not None and update.column_id not in valid_column_ids:
                raise HTTPException(
                    status_code=400,
                    detail=f"column_id '{update.column_id}' does not exist on this board",
                )
            for index, card in enumerate(cards):
                if card["id"] == update.id:
                    if update.column_id is not None:
                        card["column_id"] = update.column_id
                    if update.title is not None:
                        card["title"] = update.title
                    if update.details is not None:
                        card["details"] = update.details
                    cards[index] = card
                    break

    return {"columns": columns, "cards": cards}


@router.post("/api/ai/test")
def run_ai_test(
    payload: AIRequestPayload,
    _: Annotated[str, Depends(verify_credentials)],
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


def _fetch_board(user_id: str) -> tuple[dict, str]:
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
            }
            for c in cards
        ],
    }, board_id


def _persist_board(board_id: str, updated_board: dict) -> None:
    with get_connection() as connection:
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
                "created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, datetime('now'), datetime('now'))",
                (
                    card["id"],
                    board_id,
                    card["column_id"],
                    card["title"],
                    card["details"],
                    position,
                ),
            )


@router.post("/api/ai/boards/{user_id}/apply")
def apply_structured_ai_response(
    user_id: str,
    payload: StructuredAIResponsePayload,
    _: Annotated[str, Depends(verify_credentials)],
):
    board_data, board_id = _fetch_board(user_id)

    if payload.updates is not None:
        updated_board = apply_ai_updates_to_board(board_data, payload.updates)
        _persist_board(board_id, updated_board)

    return JSONResponse(
        {
            "message": payload.message,
            "updated": payload.updates is not None,
        }
    )


@router.post("/api/ai/boards/{user_id}/chat")
def chat_with_ai(
    user_id: str,
    payload: AIChatRequestPayload,
    _: Annotated[str, Depends(verify_credentials)],
):
    api_key = os.getenv("OPENROUTER_API_KEY")
    if not api_key:
        raise HTTPException(status_code=503, detail="OpenRouter API key is not configured")

    board_data, _ = _fetch_board(user_id)

    history_messages = [
        {"role": msg.role, "content": msg.content}
        for msg in (payload.history or [])
    ]

    messages = [
        {
            "role": "system",
            "content": (
                "You are a helpful assistant for a Kanban board. "
                "Respond with valid JSON in this exact shape: "
                '{"message": "...", "updates": {"columns": [], "cards": []}}'
                " The updates object is optional. "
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
