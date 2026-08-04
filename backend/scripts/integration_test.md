Integration test plan

This document explains how to run quick integration checks for the backend and frontend.

1. Start backend

```powershell
cd backend
venv\Scripts\activate
uvicorn app.main:app --reload
```

2. Verify health endpoint

```powershell
curl http://127.0.0.1:8010/health
# should return 200 OK and a small JSON payload
```

3. Verify DB connectivity using the helper script

```powershell
python scripts/test_db_connection.py
```

4. Start the renderer (dev)

```powershell
cd tracker-app
npm install
npm run dev
```

5. Start Electron (in a separate terminal)

```powershell
cd tracker-app
npm run electron:dev # or your usual electron start command
```

6. Manual flows to test in the running app

- Register a new user
- Login → ensure a new session is created and timer shows 0:00:00
- Let timer run a few seconds, then Pause → ensure screenshots stop and sync halts
- Simulate offline (disable network) → app should show offline modal and pause timer
- Click Continue offline → timer resumes locally and screenshots continue to save to offline-data
- Re-enable network → app should auto-sync queue and show progress
- Logout → ensure session_data.json is written and session is closed on server
