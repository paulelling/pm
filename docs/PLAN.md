# Project plan

## Part 1: Plan and approval

### Goal
Capture the implementation plan, validate assumptions, and confirm the exact behavior expected before changing code.

### Checklist
- [ ] Review the repository structure and identify what already exists in the frontend, backend, scripts, and docs.
- [ ] Confirm the deployment model: Next.js frontend served by FastAPI backend.
- [ ] Confirm the auth model: hardcoded login for `user` / `password` with per-user storage design.
- [ ] Confirm the AI response contract and define the JSON schema that will be used by the backend.
- [ ] Document all assumptions and decisions in this plan.
- [ ] Create a frontend-specific guidance file that explains the current code layout and testing conventions.
- [ ] Ask for user approval before beginning implementation work.

### Tests / verification
- [ ] Reviewers can trace each implementation step back to a documented requirement.
- [ ] The plan explicitly lists what will be verified in each later phase.

### Success criteria
- [ ] The plan is clear enough that implementation can proceed without guesswork.
- [ ] All major decisions needed for the MVP are either documented or explicitly approved.

---

## Part 2: Scaffolding

### Goal
Set up the local development environment so the app can run in Docker and the backend can respond correctly.

### Checklist
- [ ] Create or update Docker configuration for the full stack.
- [ ] Initialize the FastAPI backend under [backend](../backend).
- [ ] Add scripts for starting and stopping the app on Windows, macOS, and Linux.
- [ ] Confirm the backend serves a simple hello-world page at `/` for the initial smoke test.
- [ ] Confirm the backend exposes a simple API endpoint that returns a known JSON response.
- [ ] Document how to run the stack locally.

### Tests / verification
- [ ] Run the startup script and confirm the container/server starts successfully.
- [ ] Verify the hello page loads in the browser.
- [ ] Verify the API endpoint returns the expected response.

### Success criteria
- [ ] The app can be started and stopped consistently from the repo.
- [ ] The backend responds correctly before any frontend integration work begins.

---

## Part 3: Frontend integration

### Goal
Make the existing Next.js frontend the app that users actually see when the backend serves the site.

### Checklist
- [ ] Configure the frontend so it can be built and served correctly by the backend.
- [ ] Ensure the demo Kanban board appears at `/`.
- [ ] Verify the board works with the existing local demo data.
- [ ] Add unit tests for core board behavior.
- [ ] Add integration tests for page rendering and user-visible interactions.

### Tests / verification
- [ ] `npm run test` passes for frontend unit tests.
- [ ] The page renders the Kanban board without runtime errors.
- [ ] The board can be interacted with in a browser test.

### Success criteria
- [ ] The frontend is reachable through the backend-served app.
- [ ] The demo board appears correctly and remains usable.

---

## Part 4: Mock authentication

### Goal
Add a simple login gate so the board is not visible until valid credentials are supplied.

### Checklist
- [ ] Add a login screen at `/` requiring `user` / `password`.
- [ ] Add a logout flow that returns the user to the login state.
- [ ] Store login state in a minimal client-side session model for the MVP.
- [ ] Prevent the board from being shown before authentication succeeds.
- [ ] Add tests for successful login, failed login, and logout.

### Tests / verification
- [ ] A user cannot see the board without logging in.
- [ ] A valid login allows access.
- [ ] Logout returns to the login experience.

### Success criteria
- [ ] Authentication flow matches the MVP requirements.
- [ ] The UI behavior is covered by automated tests.

---

## Part 5: Database modeling

### Goal
Define how board data will be stored for individual users.

### Checklist
- [ ] Decide on tables or documents needed to store users, boards, columns, cards, and chat history.
- [ ] Create a JSON schema file in [docs](../docs).
- [ ] Include a short rationale explaining why the schema fits the MVP and future expansion.
- [ ] Confirm the schema is compatible with per-user storage.
- [ ] Confirm the schema supports board updates and AI context payloads.

### Tests / verification
- [ ] The schema file is reviewed and approved.
- [ ] The schema covers all required entities for the MVP.

### Success criteria
- [ ] The database design is explicit and approved before implementation.
- [ ] There is a clear path to support multiple users later.

---

## Part 6: Backend API

### Goal
Provide API routes that let the backend read and update board data for a specific user.

### Checklist
- [ ] Create endpoints for fetching the board state.
- [ ] Create endpoints for updating columns and cards.
- [ ] Ensure the DB is created automatically if it does not exist.
- [ ] Add validation for request payloads.
- [ ] Add backend unit tests for the API behavior.

### Tests / verification
- [ ] Unit tests cover success and failure responses.
- [ ] The API creates the database on first run when needed.

### Success criteria
- [ ] All board mutations are backed by the backend.
- [ ] The API behavior is covered by tests.

---

## Part 7: Frontend + backend integration

### Goal
Connect the frontend to the backend so the board is persistent and reflects real stored data.

### Checklist
- [ ] Replace demo-only state logic with backend-backed fetch and save flows.
- [ ] Handle loading, error, and retry states in the UI.
- [ ] Ensure board updates propagate correctly after edits and drag-and-drop actions.
- [ ] Add tests for API-driven board updates.

### Tests / verification
- [ ] The board loads data from the backend.
- [ ] Editing or moving cards updates persisted state.
- [ ] The UI handles API failures gracefully.

### Success criteria
- [ ] The frontend behaves as a real persistent board.
- [ ] The user sees the same board state after refresh.

---

## Part 8: AI connectivity

### Goal
Verify that the backend can successfully call OpenRouter and receive responses.

### Checklist
- [ ] Configure environment variables for the AI provider.
- [ ] Add a minimal endpoint or test path that sends a simple prompt such as `2 + 2`.
- [ ] Verify the backend receives and returns a valid response.
- [ ] Log or surface clear errors for failed AI requests.

### Tests / verification
- [ ] A controlled test confirms the backend can communicate with OpenRouter.
- [ ] Error handling is visible and understandable.

### Success criteria
- [ ] AI connectivity is proven before any board-aware prompts are added.

---

## Part 9: Structured AI board actions

### Goal
Allow the AI to respond with both a plain-language answer and optional board updates.

### Checklist
- [ ] Send the current board JSON plus the user message and conversation history to the AI.
- [ ] Define and document the response schema for the AI output.
- [ ] Support optional updates to cards, columns, or board structure.
- [ ] Validate that AI responses are safe, parsable, and within the allowed shape.
- [ ] Add tests for valid and invalid structured responses.

### Required response schema
The AI response should use this JSON shape:

```json
{
  "message": "A helpful response to the user",
  "updates": {
    "columns": [],
    "cards": []
  }
}
```

Notes:
- `message` is required.
- `updates` is optional.
- `updates.columns` is optional and may contain partial or full column updates.
- `updates.cards` is optional and may contain partial or full card updates.
- The backend should reject malformed responses instead of guessing.

### Tests / verification
- [ ] The backend accepts valid structured responses.
- [ ] The backend rejects malformed responses.
- [ ] The AI updates are applied only when the payload is valid.

### Success criteria
- [ ] The AI can provide a response and optionally update the board in a controlled way.

---

## Part 10: AI chat UI

### Goal
Add a sidebar chat experience that lets users ask questions and see the AI update the board when appropriate.

### Checklist
- [ ] Add a chat sidebar to the UI.
- [ ] Send user prompts to the backend.
- [ ] Display the AI message in the UI.
- [ ] Apply board updates from valid AI responses automatically.
- [ ] Refresh the board after AI-driven changes.
- [ ] Add tests for chat flow, board refresh, and error handling.

### Tests / verification
- [ ] Users can send a prompt and receive a response.
- [ ] AI-driven updates appear without requiring a manual refresh.
- [ ] Errors are surfaced clearly.

### Success criteria
- [ ] The chat feature works end to end with the board.
- [ ] The UI reflects AI updates immediately and correctly.