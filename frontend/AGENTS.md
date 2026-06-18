# Frontend guidance

## Purpose
This folder contains the current Next.js frontend for the Kanban MVP. The code here is the UI layer that will eventually be served by the FastAPI backend.

## Current structure
- [src/app](src/app): Next.js app router pages and layout.
- [src/components](src/components): UI components for the board, cards, columns, and add-card form.
- [src/lib](src/lib): board state helpers and data models.
- [src/test](src/test): shared test setup.

## Important implementation notes
- The current frontend is a demo-only client-side implementation.
- The main board logic lives in [src/components/KanbanBoard.tsx](src/components/KanbanBoard.tsx) and [src/lib/kanban.ts](src/lib/kanban.ts).
- Drag-and-drop behavior is handled with `@dnd-kit`.
- Tests are written with Vitest and Testing Library.

## Expected conventions
- Keep components simple and focused.
- Prefer clear prop names and small helper functions.
- Avoid over-engineering; only add code that supports the MVP requirements.
- When changing behavior, update or add tests that verify the real user flow.

## Verification commands
- Run `npm run test` to execute the frontend unit tests.
- Run `npm run lint` to check for lint issues.
- Run `npm run build` to confirm the app compiles successfully.
