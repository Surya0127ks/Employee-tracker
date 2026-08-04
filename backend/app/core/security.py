import base64
import hashlib
import hmac
import json
import os
import secrets
from datetime import datetime, timedelta, timezone


from app.core.config import settings

SECRET_KEY = settings.SECRET_KEY
TOKEN_TTL_HOURS = 24 * 7


def hash_password(password: str) -> str:
    salt = secrets.token_bytes(16)
    digest = hashlib.pbkdf2_hmac(
        "sha256",
        password.encode("utf8"),
        salt,
        150000,
    )
    return f"{base64.urlsafe_b64encode(salt).decode()}:{base64.urlsafe_b64encode(digest).decode()}"


def verify_password(password: str, password_hash: str) -> bool:
    try:
        salt_value, digest_value = password_hash.split(":", 1)
        salt = base64.urlsafe_b64decode(salt_value.encode())
        expected = base64.urlsafe_b64decode(digest_value.encode())
    except ValueError:
        return False

    actual = hashlib.pbkdf2_hmac(
        "sha256",
        password.encode("utf8"),
        salt,
        150000,
    )
    return hmac.compare_digest(actual, expected)


def _encode(value: bytes) -> str:
    return base64.urlsafe_b64encode(value).decode().rstrip("=")


def _decode(value: str) -> bytes:
    padding = "=" * (-len(value) % 4)
    return base64.urlsafe_b64decode((value + padding).encode())


def create_token(user_id: int) -> str:
    expires_at = datetime.now(timezone.utc) + timedelta(hours=TOKEN_TTL_HOURS)
    payload = {
        "sub": user_id,
        "exp": int(expires_at.timestamp()),
    }
    payload_bytes = json.dumps(payload, separators=(",", ":")).encode()
    signature = hmac.new(SECRET_KEY.encode(), payload_bytes, hashlib.sha256).digest()
    return f"{_encode(payload_bytes)}.{_encode(signature)}"


def verify_token(token: str) -> int | None:
    try:
      payload_part, signature_part = token.split(".", 1)
      payload_bytes = _decode(payload_part)
      signature = _decode(signature_part)
    except ValueError:
      return None

    expected_signature = hmac.new(
        SECRET_KEY.encode(),
        payload_bytes,
        hashlib.sha256,
    ).digest()

    if not hmac.compare_digest(signature, expected_signature):
        return None

    payload = json.loads(payload_bytes.decode())
    if int(payload["exp"]) < int(datetime.now(timezone.utc).timestamp()):
        return None

    return int(payload["sub"])
