import uuid
from typing import Annotated

import bcrypt
from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import JSONResponse

from app.auth import create_access_token, verify_token
from app.database import get_connection, get_write_connection
from app.models import LoginPayload, RegisterPayload

router = APIRouter(prefix="/api/auth")


@router.post("/register")
def register(payload: RegisterPayload):
    password_hash = bcrypt.hashpw(payload.password.encode(), bcrypt.gensalt()).decode()
    user_id = str(uuid.uuid4())

    connection = get_write_connection()
    try:
        existing = connection.execute(
            "SELECT id FROM users WHERE username = ?", (payload.username,)
        ).fetchone()
        if existing:
            raise HTTPException(status_code=409, detail="Username already taken")

        connection.execute(
            "INSERT INTO users (id, username, password_hash, created_at) VALUES (?, ?, ?, datetime('now'))",
            (user_id, payload.username, password_hash),
        )
        connection.commit()
    except Exception:
        connection.rollback()
        raise
    finally:
        connection.close()

    token = create_access_token(user_id, payload.username)
    return JSONResponse(
        {"token": token, "user": {"id": user_id, "username": payload.username}},
        status_code=201,
    )


@router.post("/login")
def login(payload: LoginPayload):
    with get_connection() as connection:
        row = connection.execute(
            "SELECT id, username, password_hash FROM users WHERE username = ?",
            (payload.username,),
        ).fetchone()

    if row is None or not bcrypt.checkpw(payload.password.encode(), row["password_hash"].encode()):
        raise HTTPException(status_code=401, detail="Invalid username or password")

    token = create_access_token(row["id"], row["username"])
    return JSONResponse({"token": token, "user": {"id": row["id"], "username": row["username"]}})


@router.get("/me")
def get_me(user: Annotated[dict, Depends(verify_token)]):
    with get_connection() as connection:
        row = connection.execute(
            "SELECT id, username, created_at FROM users WHERE id = ?",
            (user["user_id"],),
        ).fetchone()

    if row is None:
        raise HTTPException(status_code=404, detail="User not found")

    return JSONResponse(
        {"id": row["id"], "username": row["username"], "created_at": row["created_at"]}
    )
