"""Environment-driven configuration for TasteMap AI Flask backend."""
from __future__ import annotations

import os
import secrets
from pathlib import Path

from dotenv import load_dotenv

BASE_DIR = Path(__file__).resolve().parent
load_dotenv(BASE_DIR / ".env")


class Config:
    DATABASE_URL: str = os.getenv("DATABASE_URL", f"sqlite:///{BASE_DIR / 'tastemap.db'}")
    JWT_SECRET_KEY: str = os.getenv("JWT_SECRET_KEY") or secrets.token_hex(32)
    JWT_ALGORITHM: str = "HS256"
    JWT_EXP_SECONDS: int = 60 * 60 * 24 * 7  # 7 days
    AUTH_COOKIE_NAME: str = "tastemap_token"

    FLASK_ENV: str = os.getenv("FLASK_ENV", "development")
    IS_PROD: bool = FLASK_ENV.lower() == "production"
    APP_URL: str = os.getenv("APP_URL", "http://localhost:5000").strip()

    USE_LLM: bool = os.getenv("USE_LLM", "false").lower() in ("true", "1", "yes")
    LLM_API_KEY: str = os.getenv("LLM_API_KEY", "").strip()
    LLM_PROVIDER: str = os.getenv("LLM_PROVIDER", "gemini").lower().strip()

    RATE_LIMIT_STORAGE_URI: str = os.getenv("RATE_LIMIT_STORAGE_URI", "memory://")
    ADMIN_PASSCODE: str = os.getenv("ADMIN_PASSCODE", "").strip()
