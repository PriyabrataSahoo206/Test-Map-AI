"""JWT authentication in HTTP-only cookies and RBAC decorators."""
from __future__ import annotations

from datetime import datetime, timedelta, timezone
from functools import wraps
from typing import Any, Callable

import jwt
from flask import Response, g, jsonify, request
from werkzeug.security import check_password_hash, generate_password_hash

from config import Config
from models import SessionLocal, User


def hash_password(password: str) -> str:
    return generate_password_hash(password, method="pbkdf2:sha256", salt_length=16)


def verify_password(password: str, password_hash: str) -> bool:
    return check_password_hash(password_hash, password)


def sign_jwt(user: User) -> str:
    now = datetime.now(timezone.utc)
    payload = {
        "sub": str(user.id),
        "email": user.email,
        "role": user.role,
        "iat": int(now.timestamp()),
        "exp": int((now + timedelta(seconds=Config.JWT_EXP_SECONDS)).timestamp()),
    }
    return jwt.encode(payload, Config.JWT_SECRET_KEY, algorithm=Config.JWT_ALGORITHM)


def decode_jwt(token: str) -> dict[str, Any] | None:
    try:
        return jwt.decode(token, Config.JWT_SECRET_KEY, algorithms=[Config.JWT_ALGORITHM])
    except jwt.PyJWTError:
        return None


def set_auth_cookie(resp: Response, token: str) -> None:
    resp.set_cookie(
        Config.AUTH_COOKIE_NAME,
        token,
        max_age=Config.JWT_EXP_SECONDS,
        httponly=True,
        secure=Config.IS_PROD,
        samesite="None" if Config.IS_PROD else "Lax",
        path="/",
    )


def clear_auth_cookie(resp: Response) -> None:
    resp.delete_cookie(
        Config.AUTH_COOKIE_NAME,
        path="/",
        httponly=True,
        secure=Config.IS_PROD,
        samesite="None" if Config.IS_PROD else "Lax",
    )


def login_required(fn: Callable[..., Any]) -> Callable[..., Any]:
    @wraps(fn)
    def wrapper(*args: Any, **kwargs: Any) -> Any:
        token = request.cookies.get(Config.AUTH_COOKIE_NAME)
        if not token:
            auth_header = request.headers.get("Authorization", "")
            if auth_header.lower().startswith("bearer "):
                token = auth_header[7:].strip()

        if not token:
            return jsonify({"error": "Authentication required. Please sign in."}), 401

        claims = decode_jwt(token)
        if not claims or "sub" not in claims:
            resp = jsonify({"error": "Invalid or expired session token. Please sign in again."})
            clear_auth_cookie(resp)
            return resp, 401

        try:
            user_id = int(claims["sub"])
        except (TypeError, ValueError):
            return jsonify({"error": "Malformed session token."}), 401

        with SessionLocal() as db:
            user = db.get(User, user_id)
            if not user:
                resp = jsonify({"error": "User account not found."})
                clear_auth_cookie(resp)
                return resp, 401
            g.current_user = user

        return fn(*args, **kwargs)

    return wrapper


def admin_required(fn: Callable[..., Any]) -> Callable[..., Any]:
    @wraps(fn)
    @login_required
    def wrapper(*args: Any, **kwargs: Any) -> Any:
        user: User | None = getattr(g, "current_user", None)
        if not user or user.role != "admin":
            return jsonify({"error": "Admin privileges required for catalogue management."}), 403
        return fn(*args, **kwargs)

    return wrapper
