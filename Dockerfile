FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1

WORKDIR /app

RUN pip install --upgrade pip --trusted-host pypi.org --trusted-host files.pythonhosted.org

COPY backend/pyproject.toml ./
RUN pip install \
    "fastapi>=0.115,<1.0" \
    "uvicorn>=0.30,<1.0" \
    "httpx>=0.27,<1.0" \
    "pydantic>=2.0,<3.0" \
    "python-dotenv>=1.0,<2.0" \
    "PyJWT>=2.8,<3.0" \
    "bcrypt>=4.0,<5.0" \
    --trusted-host pypi.org \
    --trusted-host files.pythonhosted.org

COPY backend ./
COPY frontend/out ./frontend/out

EXPOSE 8000
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"]
