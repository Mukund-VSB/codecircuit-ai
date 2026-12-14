import hashlib
import hmac
import secrets
import sqlite3
import threading
import time
from contextlib import contextmanager
from pathlib import Path
from uuid import uuid4

from fastapi import HTTPException, Request
from pydantic import BaseModel, ConfigDict, Field, SecretStr, field_validator

DATABASE_PATH = Path(__file__).resolve().parent.parent / "runtime" / "accounts.sqlite3"
COOKIE = "codecircuit_session"
SESSION_SECONDS = 8 * 60 * 60
KDF_LIMIT = threading.BoundedSemaphore(2)
ALLOWED_ORIGINS = {"http://127.0.0.1:5173", "http://localhost:5173", "http://127.0.0.1:8000", "http://localhost:8000"}


class Credentials(BaseModel):
    model_config = ConfigDict(extra="forbid")
    username: str = Field(pattern=r"^[a-zA-Z0-9_]{3,32}$")
    password: SecretStr

    @field_validator("username")
    @classmethod
    def normalize(cls, value):
        return value.lower()

    @field_validator("password")
    @classmethod
    def password_length(cls, value):
        if not 12 <= len(value.get_secret_value()) <= 128:
            raise ValueError("Use a password of 12 to 128 characters.")
        return value


class Account(BaseModel):
    id: str
    username: str
    role: str


@contextmanager
def database():
    DATABASE_PATH.parent.mkdir(parents=True, exist_ok=True)
    connection = sqlite3.connect(str(DATABASE_PATH), timeout=5)
    connection.row_factory = sqlite3.Row
    try:
        connection.executescript("""
            CREATE TABLE IF NOT EXISTS users (
                id TEXT PRIMARY KEY, username TEXT NOT NULL UNIQUE,
                password_hash TEXT NOT NULL, role TEXT NOT NULL DEFAULT 'user'
            );
            CREATE TABLE IF NOT EXISTS sessions (
                token_hash TEXT PRIMARY KEY, user_id TEXT NOT NULL,
                csrf TEXT NOT NULL, expires_at INTEGER NOT NULL
            );
            CREATE TABLE IF NOT EXISTS auth_attempts (
                address TEXT PRIMARY KEY, window_start INTEGER NOT NULL, attempts INTEGER NOT NULL
            );
        """)
        with connection:
            yield connection
    except sqlite3.Error as error:
        raise HTTPException(status_code=503, detail="Account storage is unavailable.") from error
    finally:
        connection.close()


def check_origin(request: Request):
    origin = request.headers.get("origin")
    if (origin is not None and origin not in ALLOWED_ORIGINS) or request.headers.get("sec-fetch-site") == "cross-site":
        raise HTTPException(status_code=403, detail="This request origin is not allowed.")
    if request.headers.get("x-codecircuit-client") != "1":
        raise HTTPException(status_code=403, detail="The application request header is required.")


def rate_limit(address: str):
    now = int(time.time())
    with database() as connection:
        connection.execute("BEGIN IMMEDIATE")
        row = connection.execute("SELECT * FROM auth_attempts WHERE address = ?", (address,)).fetchone()
        if row and now - row["window_start"] < 900:
            if row["attempts"] >= 20:
                raise HTTPException(status_code=429, detail="Too many account attempts. Try again in 15 minutes.", headers={"Retry-After": "900"})
            connection.execute("UPDATE auth_attempts SET attempts = attempts + 1 WHERE address = ?", (address,))
        else:
            connection.execute("INSERT OR REPLACE INTO auth_attempts VALUES (?, ?, 1)", (address, now))
        connection.execute("DELETE FROM auth_attempts WHERE window_start < ?", (now - 86400,))


def derive(password: str, salt: bytes) -> bytes:
    if not KDF_LIMIT.acquire(blocking=False):
        raise HTTPException(status_code=429, detail="Account verification is busy. Try again shortly.")
    try:
        return hashlib.scrypt(password.encode("utf-8"), salt=salt, n=131072, r=8, p=1, maxmem=256 * 1024 * 1024, dklen=32)
    finally:
        KDF_LIMIT.release()


def create_account(credentials: Credentials) -> Account:
    salt = secrets.token_bytes(16)
    password_hash = "scrypt$" + salt.hex() + "$" + derive(credentials.password.get_secret_value(), salt).hex()
    account = Account(id=str(uuid4()), username=credentials.username, role="user")
    with database() as connection:
        if connection.execute("SELECT 1 FROM users WHERE username = ?", (account.username,)).fetchone():
            raise HTTPException(status_code=409, detail="This username is already taken.")
        try:
            connection.execute("INSERT INTO users (id, username, password_hash, role) VALUES (?, ?, ?, 'user')", (account.id, account.username, password_hash))
        except sqlite3.IntegrityError as error:
            raise HTTPException(status_code=409, detail="This username is already taken.") from error
    return account


def authenticate(credentials: Credentials) -> Account:
    with database() as connection:
        row = connection.execute("SELECT * FROM users WHERE username = ?", (credentials.username,)).fetchone()
    if row:
        _, salt, expected = row["password_hash"].split("$")
        actual = derive(credentials.password.get_secret_value(), bytes.fromhex(salt))
        valid = hmac.compare_digest(actual.hex(), expected)
    else:
        derive(credentials.password.get_secret_value(), b"\0" * 16)
        valid = False
    if not valid:
        raise HTTPException(status_code=401, detail="Incorrect username or password.")
    return Account.model_validate(dict(row))


def revoke(token: str | None):
    if token:
        with database() as connection:
            connection.execute("DELETE FROM sessions WHERE token_hash = ?", (hashlib.sha256(token.encode()).hexdigest(),))


def create_session(account: Account, old_token: str | None = None) -> tuple[str, str]:
    revoke(old_token)
    token, csrf = secrets.token_urlsafe(32), secrets.token_urlsafe(32)
    now = int(time.time())
    with database() as connection:
        connection.execute("DELETE FROM sessions WHERE expires_at <= ?", (now,))
        rows = connection.execute("SELECT token_hash FROM sessions WHERE user_id = ? ORDER BY expires_at DESC", (account.id,)).fetchall()
        for row in rows[9:]:
            connection.execute("DELETE FROM sessions WHERE token_hash = ?", (row["token_hash"],))
        connection.execute("INSERT INTO sessions VALUES (?, ?, ?, ?)", (hashlib.sha256(token.encode()).hexdigest(), account.id, csrf, now + SESSION_SECONDS))
    return token, csrf


def session_context(request: Request) -> tuple[Account, str]:
    token = request.cookies.get(COOKIE, "")
    if not token or len(token) > 200:
        raise HTTPException(status_code=401, detail="Please sign in.")
    with database() as connection:
        row = connection.execute("""SELECT u.id, u.username, u.role, s.csrf FROM sessions s
            JOIN users u ON u.id = s.user_id WHERE s.token_hash = ? AND s.expires_at > ?""",
            (hashlib.sha256(token.encode()).hexdigest(), int(time.time()))).fetchone()
    if not row:
        raise HTTPException(status_code=401, detail="Your session expired. Please sign in again.")
    return Account.model_validate(dict(row)), row["csrf"]


def require_account(request: Request) -> Account:
    account, csrf = session_context(request)
    expected_account = request.headers.get('x-codecircuit-account')
    if expected_account is not None and expected_account != account.id:
        raise HTTPException(status_code=401, detail='The account changed in another tab. Please reload your session.')
    if request.method not in {"GET", "HEAD", "OPTIONS"}:
        check_origin(request)
        supplied = request.headers.get("x-csrf-token", "")
        if not hmac.compare_digest(supplied, csrf):
            raise HTTPException(status_code=403, detail="The session security token is missing or invalid. Refresh and retry.")
    return account


def require_admin(request: Request) -> Account:
    account = require_account(request)
    if account.role != 'admin':
        raise HTTPException(status_code=403, detail='Only an administrator can publish practice questions.')
    return account


def require_application_account(request: Request):
    # Default deny for current and future application routes; only these entry points are public.
    if request.url.path in {'/api/health', '/api/auth/register', '/api/auth/login', '/api/auth/session', '/api/auth/logout'}:
        return None
    return require_account(request)
