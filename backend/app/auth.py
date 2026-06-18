import os
import secrets
from typing import Annotated

from dotenv import load_dotenv
from fastapi import Depends, HTTPException
from fastapi.security import HTTPBasic, HTTPBasicCredentials

load_dotenv()

VALID_USERNAME = os.getenv("APP_USERNAME", "user")
VALID_PASSWORD = os.getenv("APP_PASSWORD", "password")

security = HTTPBasic()


def verify_credentials(
    credentials: Annotated[HTTPBasicCredentials, Depends(security)],
) -> str:
    username_ok = secrets.compare_digest(
        credentials.username.encode(), VALID_USERNAME.encode()
    )
    password_ok = secrets.compare_digest(
        credentials.password.encode(), VALID_PASSWORD.encode()
    )
    if not (username_ok and password_ok):
        raise HTTPException(
            status_code=401,
            detail="Invalid credentials",
            headers={"WWW-Authenticate": "Basic"},
        )
    return credentials.username
