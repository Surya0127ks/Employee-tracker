import io
import os
import sys
import time
from datetime import datetime, timezone

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

from fastapi.testclient import TestClient

from app.main import app

client = TestClient(app)

email = f"testuser+{int(time.time())}@example.com"
password = "TestPass123!"
name = "Test User"

print("=== Backend endpoint smoke test ===")

print("1. GET /")
resp = client.get("/")
print(resp.status_code, resp.json())
assert resp.status_code == 200
assert resp.json().get("message") == "Employee Tracker API Running"

print("2. POST /auth/register")
resp = client.post(
    "/auth/register",
    json={"name": name, "email": email, "password": password},
)
print(resp.status_code, resp.json())
assert resp.status_code == 200
assert "token" in resp.json()

token = resp.json()["token"]
headers = {"Authorization": f"Bearer {token}"}

print("3. POST /auth/login")
resp = client.post(
    "/auth/login",
    json={"email": email, "password": password},
)
print(resp.status_code, resp.json())
assert resp.status_code == 200
assert resp.json()["user"]["email"] == email

print("4. GET /auth/me")
resp = client.get("/auth/me", headers=headers)
print(resp.status_code, resp.json())
assert resp.status_code == 200
assert resp.json()["email"] == email

print("5. POST /tracking/start")
resp = client.post("/tracking/start", headers=headers)
print(resp.status_code, resp.json())
assert resp.status_code == 200
session_id = resp.json()["session_id"]

print("6. POST /tracking/stop")
now_iso = datetime.now(timezone.utc).isoformat()
resp = client.post(
    "/tracking/stop",
    headers=headers,
    json={"session_id": session_id, "ended_at": now_iso},
)
print(resp.status_code, resp.json())
assert resp.status_code == 200

print("7. POST /screenshots/upload")
image_bytes = b"PNG\r\n\x1a\nTESTDATA"
files = {
    "image": ("test.png", io.BytesIO(image_bytes), "image/png"),
}
resp = client.post(
    "/screenshots/upload",
    headers=headers,
    data={"session_id": str(session_id), "captured_at": now_iso},
    files=files,
)
print(resp.status_code, resp.json())
assert resp.status_code == 200
screenshot_path = resp.json().get("file_path")
assert screenshot_path is not None

print("8. GET /screenshots/history")
resp = client.get("/screenshots/history", headers=headers)
print(resp.status_code, resp.json())
assert resp.status_code == 200
history = resp.json()
assert isinstance(history, list)
assert any(item["session_id"] == session_id for item in history)

screenshot_id = history[0]["id"]
print("9. GET /screenshots/{id}/image")
resp = client.get(f"/screenshots/{screenshot_id}/image", headers=headers)
print(resp.status_code, resp.headers.get("content-type"), len(resp.content))
assert resp.status_code == 200
assert resp.headers.get("content-type") == "image/png"

if screenshot_path and os.path.exists(screenshot_path):
    os.remove(screenshot_path)
    print(f"Removed temporary screenshot file: {screenshot_path}")

print("=== All endpoints passed ===")
