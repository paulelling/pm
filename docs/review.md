# Code Review — commit ceafbd9

Reviewed diff: `HEAD~1...HEAD` (the "Claude Code code review fixes" commit).

---

## Findings

### 1. Debounce timer can fire after AI apply, overwriting AI changes with stale client state

**File:** `frontend/src/components/KanbanBoard.tsx` — `sendChatPrompt` (lines 282–303), `persistBoard` (lines 105–133)

**Severity:** High

A 300ms debounce timer is started when the user drags a card or makes any mutation. `latestBoardRef.current` is set to the pre-mutation board at that moment. If the user sends an AI chat message within that 300ms window, the following sequence occurs:

1. User drags card → `persistBoard(staleBoard)` called → 300ms timer started, `latestBoardRef.current = staleBoard`
2. AI chat completes → `_persist_board` writes AI-updated board to SQLite
3. `loadBoard()` refreshes React state with the AI board
4. The 300ms timer fires → reads `latestBoardRef.current` (still `staleBoard`) → `PUT /api/boards/{user_id}` with pre-AI state
5. Server overwrites the AI changes with the stale board

The fix is to cancel the pending debounce timer at the start of `sendChatPrompt`, before initiating the AI request:

```typescript
if (persistTimerRef.current !== null) {
  clearTimeout(persistTimerRef.current);
  persistTimerRef.current = null;
}
```

---

### 2. TOCTOU race in `apply_structured_ai_response` — board read and write use separate connections

**File:** `backend/app/routers/ai.py` — `apply_structured_ai_response` (lines 164–181)

**Severity:** High

`_fetch_board` reads the board in one SQLite connection (which closes before returning). `_persist_board` opens a second connection and does a destructive DELETE+INSERT. No lock is held between these two operations. A concurrent `PUT /api/boards/{user_id}` (triggered by user drag + debounce) can write between the fetch and the persist, and `_persist_board` will then delete and re-insert the stale pre-drag snapshot merged with AI updates, silently discarding the user's concurrent change.

The fix is to hold a single write connection across the read and write in the apply path, using `isolation_level="IMMEDIATE"` so the lock is acquired before either the read or the write.

---

### 3. `_persist_board` uses deferred isolation; `save_board` uses IMMEDIATE — inconsistent write locking

**File:** `backend/app/routers/ai.py` — `_persist_board` (line 139) vs. `backend/app/routers/boards.py` — `save_board` (line 77)

**Severity:** Medium

`save_board` explicitly uses `get_write_connection()` (`isolation_level="IMMEDIATE"`) to acquire the write lock before any reads, preventing concurrent-write races. `_persist_board` uses `get_connection()` (default deferred isolation), acquiring the write lock only at the first write statement (the `DELETE`). This is inconsistent: a developer auditing the AI path for the same protections applied to the board path will not find them. Under concurrent AI apply requests, both can read past the deferred-mode gate before either has the write lock, leading to contention and potential SQLITE_BUSY errors.

Fix: replace `get_connection()` with `get_write_connection()` in `_persist_board`, and switch from the context manager pattern to the explicit try/except/finally commit/rollback pattern used in `save_board`.

---

### 4. Current user message is duplicated in the AI message list

**File:** `frontend/src/components/KanbanBoard.tsx` (lines 254–268) and `backend/app/routers/ai.py` (lines 196–216)

**Severity:** Medium

The frontend constructs `nextMessages` by appending the current user message to `chatMessages`, then sends `history: nextMessages`. The backend iterates over `payload.history` and inserts all entries as `history_messages` before appending a final structured user message containing `payload.prompt`. The result is that the AI receives two consecutive user-role messages with the same content: one plain-text (from history) and one structured JSON (the current-turn message). Two consecutive user turns without an assistant response between them is an unusual context shape that can degrade model output quality.

Fix: send only prior turns in `history` (not including the current message), so the backend's structured user message is the sole representation of the current turn:

```typescript
body: JSON.stringify({ prompt, history: chatMessages }),  // chatMessages, not nextMessages
```

---

### 5. Authenticated username is never validated against the `user_id` path parameter

**File:** `backend/app/routers/boards.py` (line 16), `backend/app/routers/ai.py` (lines 68, 168, 188)

**Severity:** Medium

`verify_credentials` validates HTTP Basic credentials and returns the authenticated username, but every endpoint discards it (`_: Annotated[str, Depends(verify_credentials)]`). The `user_id` path parameter is never compared to the authenticated identity. Any client with valid credentials can read or overwrite any other user's board by supplying a different `user_id` in the URL.

In the current single-user system (`user`/`password`) this has no practical impact, but it is a structural authorization gap. Fix: compare the returned username against `user_id` and raise a 403 if they do not match, or derive `user_id` from the authenticated identity instead of taking it from the path.
