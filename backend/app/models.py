from typing import Literal

from pydantic import BaseModel, field_validator


# ── Auth ──────────────────────────────────────────────────────────────────────

class RegisterPayload(BaseModel):
    username: str
    password: str

    @field_validator("username")
    @classmethod
    def username_valid(cls, v: str) -> str:
        v = v.strip()
        if len(v) < 2:
            raise ValueError("Username must be at least 2 characters")
        if len(v) > 40:
            raise ValueError("Username must be at most 40 characters")
        return v

    @field_validator("password")
    @classmethod
    def password_valid(cls, v: str) -> str:
        if len(v) < 6:
            raise ValueError("Password must be at least 6 characters")
        return v


class LoginPayload(BaseModel):
    username: str
    password: str


# ── Boards ────────────────────────────────────────────────────────────────────

class CreateBoardPayload(BaseModel):
    title: str
    description: str = ""

    @field_validator("title")
    @classmethod
    def title_valid(cls, v: str) -> str:
        v = v.strip()
        if not v:
            raise ValueError("Title cannot be empty")
        return v


class UpdateBoardPayload(BaseModel):
    title: str | None = None
    description: str | None = None


class BoardColumnPayload(BaseModel):
    id: str
    title: str


class BoardCardPayload(BaseModel):
    id: str
    column_id: str
    title: str
    details: str = ""
    due_date: str | None = None
    priority: Literal["low", "medium", "high"] | None = None
    labels: list[str] = []


class BoardDataPayload(BaseModel):
    columns: list[BoardColumnPayload]
    cards: list[BoardCardPayload]


# ── AI ────────────────────────────────────────────────────────────────────────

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
    due_date: str | None = None
    priority: Literal["low", "medium", "high"] | None = None
    labels: list[str] | None = None


class AIUpdatesPayload(BaseModel):
    columns: list[AIColumnUpdatePayload] | None = None
    cards: list[AICardUpdatePayload] | None = None


class StructuredAIResponsePayload(BaseModel):
    message: str
    updates: AIUpdatesPayload | None = None


class ChatMessagePayload(BaseModel):
    role: Literal["user", "assistant"]
    content: str


class AIChatRequestPayload(BaseModel):
    prompt: str
    history: list[ChatMessagePayload] | None = None
