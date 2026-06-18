import json
import os
from pathlib import Path

import sqlite3
import httpx
from dotenv import load_dotenv
from fastapi import FastAPI, HTTPException
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

load_dotenv()

app = FastAPI()

DB_PATH = Path(__file__).resolve().parent.parent / "project_management.db"


def get_connection() -> sqlite3.Connection:
    connection = sqlite3.connect(DB_PATH)
    connection.row_factory = sqlite3.Row
    return connection


def init_db() -> None:
    with get_connection() as connection:
        connection.executescript(
            """
            CREATE TABLE IF NOT EXISTS users (
                id TEXT PRIMARY KEY,
                username TEXT UNIQUE NOT NULL,
                password_hash TEXT NOT NULL,
                created_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS boards (
                id TEXT PRIMARY KEY,
                user_id TEXT NOT NULL REFERENCES users(id),
                title TEXT NOT NULL,
                created_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS board_columns (
                id TEXT PRIMARY KEY,
                board_id TEXT NOT NULL REFERENCES boards(id),
                title TEXT NOT NULL,
                position INTEGER NOT NULL
            );

            CREATE TABLE IF NOT EXISTS cards (
                id TEXT PRIMARY KEY,
                board_id TEXT NOT NULL REFERENCES boards(id),
                column_id TEXT NOT NULL REFERENCES board_columns(id),
                title TEXT NOT NULL,
                details TEXT NOT NULL DEFAULT '',
                position INTEGER NOT NULL,
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL
            );
            """
        )


def find_frontend_build_dir() -> Path | None:
    current_path = Path(__file__).resolve()
    for candidate in [current_path.parent, *current_path.parents]:
        build_dir = candidate / "frontend" / "out"
        if build_dir.exists():
            return build_dir
    return None


frontend_build_dir = find_frontend_build_dir()


class BoardColumnPayload(BaseModel):
    id: str
    title: str


class BoardCardPayload(BaseModel):
    id: str
    column_id: str
    title: str
    details: str = ""


class BoardPayload(BaseModel):
    user_id: str
    columns: list[BoardColumnPayload]
    cards: list[BoardCardPayload]


class AIRequestPayload(BaseModel):
    prompt: str


class AIColumnUpdatePayload(BaseModel):
    id: str
    title: str | None = None


class AICardUpdatePayload(BaseModel):
    id: str
    column_id: str | None = None
    title: str | None = None
    details: str | None = None


class AIUpdatesPayload(BaseModel):
    columns: list[AIColumnUpdatePayload] | None = None
    cards: list[AICardUpdatePayload] | None = None


class StructuredAIResponsePayload(BaseModel):
    message: str
    updates: AIUpdatesPayload | None = None


class AIChatRequestPayload(BaseModel):
    prompt: str
    history: list[dict] | None = None


@app.on_event("startup")
def startup_event() -> None:
    init_db()


@app.get("/health")
def health_check():
    return JSONResponse({"status": "ok"})


@app.get("/api/boards/{user_id}")
def get_board(user_id: str):
    init_db()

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


@app.put("/api/boards/{user_id}")
def save_board(user_id: str, payload: BoardPayload):
    init_db()

    if payload.user_id != user_id:
        raise HTTPException(status_code=400, detail="User mismatch")

    with get_connection() as connection:
        board_row = connection.execute(
            "SELECT id FROM boards WHERE user_id = ?",
            (user_id,),
        ).fetchone()

        if board_row is None:
            board_id = f"board-{user_id}"
            connection.execute(
                "INSERT INTO boards (id, user_id, title, created_at) VALUES (?, ?, ?, datetime('now'))",
                (board_id, user_id, "Project Board"),
            )
        else:
            board_id = board_row["id"]

        connection.execute(
            "DELETE FROM cards WHERE board_id = ?",
            (board_id,),
        )
        connection.execute(
            "DELETE FROM board_columns WHERE board_id = ?",
            (board_id,),
        )

        for position, column in enumerate(payload.columns):
            connection.execute(
                "INSERT INTO board_columns (id, board_id, title, position) VALUES (?, ?, ?, ?)",
                (column.id, board_id, column.title, position),
            )

        for position, card in enumerate(payload.cards):
            connection.execute(
                "INSERT INTO cards (id, board_id, column_id, title, details, position, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, datetime('now'), datetime('now'))",
                (
                    card.id,
                    board_id,
                    card.column_id,
                    card.title,
                    card.details,
                    position,
                ),
            )

    return JSONResponse({"status": "ok"})


@app.post("/api/ai/test")
def run_ai_test(payload: AIRequestPayload):
    api_key = os.getenv("OPENROUTER_API_KEY")
    if not api_key:
        raise HTTPException(
            status_code=503,
            detail="OpenRouter API key is not configured",
        )

    try:
        response = httpx.post(
            "https://openrouter.ai/api/v1/chat/completions",
            headers={
                "Authorization": f"Bearer {api_key}",
                "Content-Type": "application/json",
                "HTTP-Referer": "http://localhost",
                "X-Title": "Project Management MVP",
            },
            json={
                "model": "openai/gpt-oss-120b",
                "messages": [{"role": "user", "content": payload.prompt}],
                "temperature": 0.1,
            },
            timeout=30.0,
        )
        response.raise_for_status()
        data = response.json()
        message = data.get("choices", [{}])[0].get("message", {}).get("content")

        if not isinstance(message, str) or not message.strip():
            raise HTTPException(
                status_code=503,
                detail="Invalid AI response",
            )

        return JSONResponse({"response": message.strip()})
    except httpx.HTTPError as exc:
        raise HTTPException(
            status_code=503,
            detail="Failed to reach AI provider",
        ) from exc
    except (KeyError, IndexError, TypeError, ValueError):
        raise HTTPException(
            status_code=503,
            detail="Invalid AI response",
        )


def apply_ai_updates_to_board(
    board_data: dict,
    updates: AIUpdatesPayload,
) -> dict:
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

    if updates.cards:
        for update in updates.cards:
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


@app.post("/api/ai/boards/{user_id}/apply")
def apply_structured_ai_response(
    user_id: str,
    payload: StructuredAIResponsePayload,
):
    init_db()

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

    board_data = {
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

    updated_board = board_data
    if payload.updates is not None:
        updated_board = apply_ai_updates_to_board(board_data, payload.updates)

        with get_connection() as connection:
            connection.execute(
                "DELETE FROM cards WHERE board_id = ?",
                (board_id,),
            )
            connection.execute(
                "DELETE FROM board_columns WHERE board_id = ?",
                (board_id,),
            )

            for position, column in enumerate(updated_board["columns"]):
                connection.execute(
                    "INSERT INTO board_columns (id, board_id, title, position) VALUES (?, ?, ?, ?)",
                    (column["id"], board_id, column["title"], position),
                )

            for position, card in enumerate(updated_board["cards"]):
                connection.execute(
                    "INSERT INTO cards (id, board_id, column_id, title, details, position, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, datetime('now'), datetime('now'))",
                    (
                        card["id"],
                        board_id,
                        card["column_id"],
                        card["title"],
                        card["details"],
                        position,
                    ),
                )

    return JSONResponse(
        {
            "message": payload.message,
            "updated": payload.updates is not None,
        }
    )


@app.post("/api/ai/boards/{user_id}/chat")
def chat_with_ai(user_id: str, payload: AIChatRequestPayload):
    api_key = os.getenv("OPENROUTER_API_KEY")
    if not api_key:
        raise HTTPException(
            status_code=503,
            detail="OpenRouter API key is not configured",
        )

    init_db()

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

    board_json = {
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

    history = payload.history or []
    prompt_payload = {
        "board": board_json,
        "user_message": payload.prompt,
        "conversation_history": history,
    }

    try:
        response = httpx.post(
            "https://openrouter.ai/api/v1/chat/completions",
            headers={
                "Authorization": f"Bearer {api_key}",
                "Content-Type": "application/json",
                "HTTP-Referer": "http://localhost",
                "X-Title": "Project Management MVP",
            },
            json={
                "model": "openai/gpt-oss-120b",
                "messages": [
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
                    {
                        "role": "user",
                        "content": str(prompt_payload),
                    },
                ],
                "temperature": 0.1,
            },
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
        raise HTTPException(
            status_code=503,
            detail="Failed to reach AI provider",
        ) from exc


if frontend_build_dir is not None:
    app.mount(
        "/",
        StaticFiles(directory=frontend_build_dir, html=True),
        name="frontend",
    )
