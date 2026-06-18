# Code review

## Summary

This is a single-user Kanban board with a FastAPI/SQLite backend and a Next.js static-export frontend, glued together by a Docker build. The codebase is clean and readable for its scope. The most serious issues are an entirely client-side authentication scheme that provides zero actual access control, a TOCTOU race on the board save endpoint that can silently lose data under concurrent saves, and a missing `pydantic` dependency in the backend that will crash the container on first run. Several additional security, correctness, and schema-drift issues are documented below.

---

## Findings

### [Critical] Authentication is purely cosmetic — any user can read or write any board

**File:** `D:/AI/pm/frontend/src/components/AuthGate.tsx:6-7` and `D:/AI/pm/backend/app/main.py:136-239`

**Issue:** Credentials (`user`/`password`) are hardcoded in the frontend bundle and compared entirely in the browser. The backend has no authentication layer at all. Any HTTP client that knows (or guesses) a `user_id` string can call `GET /api/boards/{user_id}` or `PUT /api/boards/{user_id}` without ever going through the login screen. The `users` table exists in the schema but is never populated or consulted at runtime.

**Impact:** Complete data exposure and arbitrary data mutation by any party that can reach port 8000. In the Docker configuration the port is bound to `0.0.0.0` with no network restrictions, so this is reachable from the host and any container on the same Docker network.

**Fix:** Add a backend session/token mechanism. At minimum, generate a signed token (e.g. a short-lived JWT or a random secret stored in the session) on login and require it on every API call via an `Authorization` header or cookie. The frontend constant check can stay as a UX shortcut only if the server independently enforces identity.

---

### [Critical] Missing `pydantic` in `pyproject.toml` — app will crash on import

**File:** `D:/AI/pm/backend/pyproject.toml:5-10`

**Issue:** `pydantic` is not listed as a dependency. FastAPI depends on pydantic and pip/uv will install it as a transitive dependency of fastapi, so this works by accident locally. However, the Dockerfile installs dependencies from `pyproject.toml` only (`uv sync`), and any future version of fastapi that loosens or changes its pydantic pin, or any environment that resolves differently, will break. More practically, `uv sync` with the current `pyproject.toml` installs pydantic only because fastapi declares it — if a developer ever isolates the backend package, the import chain breaks.

**Impact:** Silent fragility; a routine `uv add` or fastapi upgrade could drop pydantic from the resolved set and crash `app.main` on startup.

**Fix:** Add `pydantic>=2.0,<3.0` as an explicit dependency.

---

### [High] TOCTOU race on PUT /api/boards/{user_id} can silently lose data

**File:** `D:/AI/pm/backend/app/main.py:189-239`

**Issue:** The save strategy is delete-all-then-reinsert inside a single `with get_connection()` block. SQLite's default isolation level for Python's `sqlite3` module is "deferred" — the write lock is not acquired until the first write statement executes. Two concurrent `PUT` requests can both read the board-existence check before either acquires the write lock, and whichever commit lands second wins, silently discarding the other's changes. The frontend fires `persistBoard` on every individual mutation (rename, add card, delete card, drag-drop) without any debounce or locking, making this race reachable in normal rapid-interaction usage.

**Impact:** Data loss. A fast user who renames a column and immediately adds a card could lose the rename; an AI apply that races with a user drag could discard either change.

**Fix:** Two complementary approaches: (1) Wrap the read-check and writes in an explicit `BEGIN IMMEDIATE` transaction so the write lock is taken at the start. (2) Add client-side debouncing on `persistBoard` (e.g. 300–500 ms) so rapid mutations are coalesced into a single network call. Both together eliminate the race entirely.

---

### [High] AI chat endpoint accepts arbitrary `history` payload from the client without validation

**File:** `D:/AI/pm/backend/app/main.py:121-124` and `414-531`

**Issue:** `AIChatRequestPayload.history` is typed as `list[dict] | None` with no schema constraints. The client sends the full conversation history on every request, and the server forwards it verbatim as `"conversation_history"` into the AI prompt payload. A malicious client can inject arbitrary content into the conversation history, including crafted "assistant" turns with false context. Because the system prompt says "Only use ids that exist in the provided board," an attacker who injects a fake assistant message claiming certain IDs are valid can cause the AI to generate `apply` payloads that corrupt the board.

**Impact:** Prompt injection through client-controlled history; combined with the absent auth, any user can inject history targeting any other user's board.

**Fix:** Never trust client-supplied conversation history for security decisions. Either store conversation history server-side (the `ai_conversations`/`ai_messages` tables exist in the schema but are not used), or discard `history` entirely and always reconstruct context from the current board state server-side.

---

### [High] `apply` endpoint accepts AI update payloads that can reference arbitrary column/card IDs

**File:** `D:/AI/pm/backend/app/main.py:290-319`

**Issue:** `apply_ai_updates_to_board` applies updates by matching on `id` fields. The function silently skips non-matching IDs (via the `break`-after-match pattern), so a non-existent ID is a no-op. However, `AICardUpdatePayload.column_id` is not validated against the set of existing column IDs before being written to the database. A client (or compromised AI response) can set `column_id` to a value that does not exist in `board_columns`, inserting a card with a dangling FK. Because SQLite does not enforce FK constraints by default (PRAGMA `foreign_keys` is off), the INSERT succeeds and the board becomes inconsistent — the card exists in `cards` but no column references it.

**Impact:** Board corruption; cards become permanently invisible (they have no column to appear in) and cannot be deleted through the UI.

**Fix:** Before writing, validate that every `card.column_id` in the updated set is present in `updated_board["columns"]`. Also enable `PRAGMA foreign_keys = ON` immediately after opening each connection.

---

### [High] `@app.on_event("startup")` is deprecated since FastAPI 0.93

**File:** `D:/AI/pm/backend/app/main.py:126-128`

**Issue:** `@app.on_event("startup")` was deprecated in FastAPI 0.93 (released February 2023) in favour of the `lifespan` context manager. The project declares `fastapi>=0.115` in `pyproject.toml`, well past the deprecation point. FastAPI currently still honours the decorator but emits a `DeprecationWarning` and the decorator will eventually be removed.

**Impact:** Will break on a future fastapi minor/patch release with no other code changes.

**Fix:** Replace with a `lifespan` function:

```python
from contextlib import asynccontextmanager

@asynccontextmanager
async def lifespan(app: FastAPI):
    init_db()
    yield

app = FastAPI(lifespan=lifespan)
```

---

### [High] `uv sync` in Dockerfile does not install the `test` optional group — but more critically installs no lock file

**File:** `D:/AI/pm/Dockerfile:22`

**Issue:** `uv sync` without `--frozen` and without copying a `uv.lock` file into the image resolves dependencies from scratch on every build. The `uv.lock` file is present in the repo (listed in git status) but is not `COPY`'d before `uv sync` runs. This means each Docker build can silently resolve different transitive dependency versions than what was tested locally, defeating the purpose of a lock file. It also means `uv sync` will fail in a fully offline build environment.

**Impact:** Non-reproducible builds; dependency drift between developer machines and production container.

**Fix:** Add `COPY backend/uv.lock ./` before the `RUN uv sync` line, and use `uv sync --frozen` to enforce the locked versions.

---

### [Medium] `persistBoard` is called inside `setBoard` updater function — side effects inside a React state updater

**File:** `D:/AI/pm/frontend/src/components/KanbanBoard.tsx:158-175`, `182-197`, `205-226`, `233-256`

**Issue:** In every mutation handler, `void persistBoard(nextBoard)` is called inside the `setBoard(prev => ...)` updater callback. React may call state updater functions more than once in Strict Mode (double-invocation in development) and, more practically, updater functions are supposed to be pure. Calling an async side effect (a `fetch` PUT) inside an updater means the network call can fire twice in development and the function escapes the normal React rendering lifecycle, making it impossible to cancel or debounce.

**Impact:** Duplicate network calls in development (Strict Mode double-invoke); structural unsoundness that will cause subtle bugs if any of these handlers are ever called in a concurrent feature context.

**Fix:** Move `persistBoard` outside the updater. Capture `nextBoard` before calling `setBoard`, then call `void persistBoard(nextBoard)` after:

```ts
const nextBoard = { ...prev, ... };
setBoard(nextBoard);
void persistBoard(nextBoard);
```

Because the updater is currently synchronous and always returns the same value for the same `prev`, this is a safe mechanical refactor.

---

### [Medium] Chat error handler removes the last message but leaves assistant message already appended

**File:** `D:/AI/pm/frontend/src/components/KanbanBoard.tsx:293-321`

**Issue:** In `sendChatPrompt`, the user message is appended to `chatMessages` before the fetch (line 272-273), and the assistant message is appended after the chat response succeeds (lines 293-296). If the subsequent `apply` fetch fails, the `catch` block removes only the last message (`prev.slice(0, -1)`) — which by this point is the assistant message. The user message added at the start of the function remains in state, so the UI shows an orphaned user message with no assistant reply, and `setChatError` sets a generic error string. This is slightly confusing UX but is also a logic error: the slice is removing the assistant message rather than the user message that was never "confirmed."

**Impact:** Minor UX confusion; the chat history is left in a misleading state after an apply failure.

**Fix:** Track whether the assistant message has been appended before deciding how many messages to trim, or save a snapshot of `chatMessages` before mutation and restore it on error.

---

### [Medium] `loadBoard` is in the `useCallback` dependency array of itself (via `persistBoard`) — infinite loop risk on 404

**File:** `D:/AI/pm/frontend/src/components/KanbanBoard.tsx:111-143`

**Issue:** `loadBoard` depends on `persistBoard` (line 138), and `persistBoard` depends on `userId` (line 96-109). When the board returns 404, `loadBoard` calls `await persistBoard(fallbackBoard)` (line 122) and then `setBoard` (line 123). If `persistBoard` throws (network error during the bootstrap PUT), the `catch` block sets `error` state and calls `setIsLoading(false)`, but the board is `null`, which renders the error screen correctly. This path is fine. However, on a genuine 404 with a successful bootstrap PUT, the `setBoard(fallbackBoard)` call re-renders, `loadBoard` is re-evaluated due to `persistBoard`/`userId` deps, and `useEffect` re-fires — meaning the board is fetched again immediately. Since the PUT just succeeded the second fetch will return 200 and set the board again. This is a redundant round-trip, not an infinite loop, but it is a wasted network call on every first load for a new user.

**Impact:** One extra GET on first load; low severity but indicative of the over-inclusion of `persistBoard` in `loadBoard`'s dependency list.

**Fix:** Separate the bootstrap logic from the load logic, or use a `useRef` sentinel to skip the re-fetch after a successful bootstrap.

---

### [Medium] `--purple-secondary` CSS variable is undefined — buttons render with no background

**File:** `D:/AI/pm/frontend/src/app/globals.css:3-13`, `D:/AI/pm/frontend/src/components/AuthGate.tsx:43,91`, `D:/AI/pm/frontend/src/components/KanbanBoard.tsx:491`

**Issue:** `globals.css` defines `--secondary-purple: #753991` but three components reference `var(--purple-secondary)` (note the reversed word order). Browsers silently treat an undefined CSS variable as the empty string, causing `bg-[var(--purple-secondary)]` to resolve to no background color at all. The Sign In button, the Log out button, and the AI chat Send button all use this variable.

**Impact:** Three interactive buttons render without their intended purple background. The buttons are still visible (they have text and shape) but lose their intended visual style and may have poor contrast against the white form surface.

**Fix:** Either rename `--secondary-purple` to `--purple-secondary` in `globals.css`, or update the three component class strings to use `var(--secondary-purple)`.

---

### [Medium] `init_db()` is called redundantly on every API request

**File:** `D:/AI/pm/backend/app/main.py:138,191,328,423`

**Issue:** `init_db()` is called at startup via the `on_event` hook and also at the beginning of every handler function that touches the database. `init_db` runs `CREATE TABLE IF NOT EXISTS` for all four tables on every request. This executes four DDL statements per request, acquires and releases a write lock, and generates unnecessary I/O. It is presumably defensive against the startup hook not having run, but the startup hook is authoritative and the per-request calls are redundant.

**Impact:** Minor performance overhead on every request; not a correctness bug but introduces unnecessary database churn.

**Fix:** Remove the `init_db()` calls from the individual handler functions. Rely solely on the startup hook (or the replacement `lifespan` handler).

---

### [Medium] `apply` endpoint re-reads the board from the database but the frontend also reloads via `loadBoard` — two sources of truth

**File:** `D:/AI/pm/frontend/src/components/KanbanBoard.tsx:299-316`

**Issue:** After a successful AI apply, the frontend calls `loadBoard()` to refresh from the backend (line 315). This is correct and ensures the UI reflects the server state. However, `persistBoard` (which fires on every user mutation) calls `PUT /api/boards/{user_id}` with the current client-side board state. If an AI apply is in flight when the user makes a manual change, the `loadBoard` after apply will overwrite the manual change, because the backend's `apply` endpoint operates on the database state at the time of the apply call — which predates the manual PUT that may have landed concurrently.

**Impact:** User edits made while an AI apply is processing can be silently discarded when `loadBoard` returns.

**Fix:** Disable user interaction (or queue mutations) while `isChatLoading` is true. The Send button is already disabled during loading (`disabled={isChatLoading}`), but keyboard interaction on the board (drag, rename, add card) is not blocked.

---

### [Low] `test_find_frontend_build_dir_finds_project_output` requires the frontend to be built before tests run

**File:** `D:/AI/pm/backend/tests/test_main.py:20-24`

**Issue:** This test asserts that `find_frontend_build_dir()` returns a non-`None` path pointing at a real `out/` directory. It will pass only if `npm run build` has been run before `pytest`. In CI or a clean checkout this test will fail silently or with a confusing assertion error, not a meaningful test failure message.

**Impact:** Brittle test; breaks in CI unless the Makefile/CI pipeline explicitly builds the frontend first.

**Fix:** Either mock `find_frontend_build_dir` in this test, or document the prerequisite clearly and gate the test with a `pytest.mark.skipif` that checks for the directory's existence.

---

### [Low] `boardPayload` test fixture is duplicated verbatim between the two unit test files

**File:** `D:/AI/pm/frontend/src/components/AuthGate.test.tsx:8-29`, `D:/AI/pm/frontend/src/components/KanbanBoard.test.tsx:8-29`

**Issue:** The `boardPayload` constant and the `mockFetch` setup in `beforeEach` are identical in both files. This is copy-paste duplication.

**Impact:** When the API response shape changes, both files must be updated separately. Low risk now but will drift.

**Fix:** Extract to a shared test fixture file, e.g. `src/test/fixtures.ts`.

---

### [Low] `createId` uses `Math.random()` — not cryptographically unique

**File:** `D:/AI/pm/frontend/src/lib/kanban.ts:164-168`

**Issue:** `Math.random()` produces 32 bits of entropy. With 8 cards on the initial board and typical usage, collisions are extremely unlikely, but in an automated or high-volume scenario (AI creating many cards rapidly) the probability is non-trivial. The ID is used as a database primary key.

**Impact:** Negligible in practice for a single-user MVP; worth noting before the app scales.

**Fix:** Use `crypto.randomUUID()` (available in all modern browsers and Node 14.17+) to get 122 bits of entropy.

---

### [Low] `docker-compose.yml` has no volume mount — database is lost on container restart

**File:** `D:/AI/pm/docker-compose.yml`

**Issue:** The SQLite database file is written inside the container at the path computed by `DB_PATH` in `main.py` (relative to `__file__`). No volume is mounted, so every `docker compose up` after a container replacement starts with an empty database.

**Impact:** All user data is lost whenever the container is rebuilt or replaced. Acceptable for development but a data-loss trap for any demo or persistent use.

**Fix:** Add a named volume and mount it over the directory containing the database file:

```yaml
volumes:
  db_data:

services:
  backend:
    volumes:
      - db_data:/app/backend
```

(adjust the path to match where `project_management.db` lands inside the container).

---

### [Low] AI prompt sends board state as Python `str()` of a dict, not JSON

**File:** `D:/AI/pm/backend/app/main.py:499`

**Issue:** `"content": str(prompt_payload)` converts a Python dict to its `repr` string, which uses single quotes, `True`/`False` (Python booleans), and `None` instead of JSON-standard double quotes, `true`/`false`, and `null`. The AI model receives syntactically non-standard content that it must interpret heuristically.

**Impact:** The model will almost certainly parse it correctly given context, but it is unnecessary imprecision. If the model ever returns IDs or strings copied from the input, it might reproduce Python repr syntax in its response, causing JSON parse failures.

**Fix:** Use `json.dumps(prompt_payload)` instead of `str(prompt_payload)`.

---

### [Low] `useMemo` import in `AuthGate.tsx` is unused

**File:** `D:/AI/pm/frontend/src/components/AuthGate.tsx:3`

**Issue:** `useMemo` is imported but never used in the component.

**Impact:** Dead code; minor bundle noise. TypeScript/ESLint should flag this.

**Fix:** Remove `useMemo` from the import.

---

### [Low] Schema drift — `ai_conversations` and `ai_messages` tables defined in schema but never created

**File:** `D:/AI/pm/docs/database-schema.json:48-65`, `D:/AI/pm/backend/app/main.py:28-62`

**Issue:** `database-schema.json` documents two tables (`ai_conversations`, `ai_messages`) that are entirely absent from the `init_db()` DDL and from all backend code. The chat endpoint does not persist history server-side at all.

**Impact:** The schema document is misleading; a developer reading it would expect server-side conversation persistence and be confused. The missing tables are also the correct fix for the client-supplied history injection issue described above.

**Fix:** Either add the tables to `init_db()` and implement server-side history, or remove the tables from the schema document until that work is planned.
