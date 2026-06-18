from typing import Literal

from pydantic import BaseModel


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


class ChatMessagePayload(BaseModel):
    role: Literal["user", "assistant"]
    content: str


class AIChatRequestPayload(BaseModel):
    prompt: str
    history: list[ChatMessagePayload] | None = None
