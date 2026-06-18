# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

A Kanban board MVP with an AI chat sidebar. It runs as a single Docker container: the Next.js frontend is built to a static export (`frontend/out/`), and the FastAPI backend serves it at `/` while also exposing the REST and AI endpoints.

Hardcoded login: `user` / `password`. The authenticated username is used directly as the `user_id` in all API calls.

## Commands

### Full stack (Docker)
```powershell
./scripts/start.ps1   # build image and start container at http://localhost:8000
./scripts/stop.ps1    # stop container
```

### Frontend (local dev)
```bash
cd frontend
npm install
npm run dev           # dev server
npm run build         # static export to frontend/out/
npm run lint
npm run test          # unit tests (Vitest)
npm run test:all      # unit + e2e (Playwright)
```

### Backend (local dev)
```bash
cd backend
uv sync
uv run uvicorn app.main:app --reload   # dev server on port 8000
uv run pytest                          # all tests
uv run pytest tests/test_main.py::test_health_check   # single test
```

## Architecture

### Request flow
```
Browser → FastAPI (port 8000)
           ├── GET /            → serves frontend/out/ (static HTML/JS)
           ├── GET /api/boards/{user_id}   → SQLite board state
           ├── PUT /api/boards/{user_id}   → full board overwrite
           ├── POST /api/ai/boards/{user_id}/chat   → OpenRouter call
           └── POST /api/ai/boards/{user_id}/apply  → apply AI updates to DB
```

### Frontend data model
`KanbanBoard` maintains `BoardData` in React state:
```ts
{ columns: Column[], cards: Record<id, Card> }
```
Each `Column` has a `cardIds: string[]` that defines order. The backend stores a flat list of cards with `column_id` and `position` integers; `payloadToBoard` / `boardToPayload` convert between the two shapes.

### AI flow
1. `POST /api/ai/boards/{user_id}/chat` — sends the full board JSON + user prompt to OpenRouter (`openai/gpt-oss-120b`). Returns `{ message, updates }`.
2. If `updates` is present, the frontend immediately calls `POST /api/ai/boards/{user_id}/apply`, which writes changes to SQLite and returns the updated board. The frontend then calls `loadBoard()` to refresh state.

The required AI response shape (validated via Pydantic):
```json
{ "message": "...", "updates": { "columns": [], "cards": [] } }
```
`updates` is optional; `updates.columns[].title` and `updates.cards[].{column_id,title,details}` are all optional (partial updates).

### Board persistence
`PUT /api/boards/{user_id}` is a full replace: it deletes all existing columns and cards for the board and re-inserts the full payload. There is no partial patch endpoint.

### Database
SQLite at `backend/project_management.db`. Schema: `users`, `boards`, `board_columns`, `cards`. The DB is created and schema is applied on startup via `init_db()`. The first `PUT` for a user creates their board row automatically.

### Static export constraint
`next.config.ts` uses `output: "export"` — the frontend must be a fully static site. No Next.js server features (server components that fetch, API routes, middleware) can be used. All API calls go to the FastAPI backend.

### Environment
`OPENROUTER_API_KEY` must be set in a `.env` file at the project root. The backend loads it via `python-dotenv`.

## Coding standards

- No over-engineering, no unnecessary defensive programming, no extra features.
- No emojis anywhere.
- Identify root cause before fixing bugs — prove with evidence, do not guess.
- Keep READMEs minimal.
- Use latest idiomatic approaches for each language/framework.

## Color scheme (CSS variables)
- `--accent-yellow`: `#ecad0a`
- `--primary-blue`: `#209dd7`
- `--purple-secondary`: `#753991`
- `--navy-dark`: `#032147`
- `--gray-text`: `#888888`
