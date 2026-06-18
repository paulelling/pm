# Backend guidance

## Purpose
This folder will contain the FastAPI backend that serves the Next.js application and exposes API endpoints for board data and AI interactions.

## Expected structure
- `app/`: application code for the API.
- `tests/`: backend unit tests.
- `pyproject.toml`: project metadata and Python dependencies.

## Implementation notes
- The backend should serve the frontend from the root route when the app is running in production mode.
- Keep the API surface small and explicit.
- Use environment variables for configuration values such as API keys.
- Add tests for API behavior before moving on to frontend integration.

## Verification commands
- Run `python -m uvicorn app.main:app --reload` during local development.
- Run backend tests with the project’s configured test command once they are added.