# TrackFlow - Employee Productivity Suite

## Screenshots

These screenshots show the current TrackFlow desktop app UI across login and tracker screens.


### Employee Tracker
![TrackFlow Sign-in Dark Mode](docs/screenshots/sign-dark.png)
![TrackFlow Tracker Dark Mode](docs/screenshots/tracker-dark.png)
![TrackFlow Tracker Light Mode](docs/screenshots/tracker-light.png)
![TrackFlow Admin Light Mode](docs/screenshots/admin.png)


TrackFlow is a desktop employee time-tracking app built with Electron and React for the frontend and FastAPI for the backend. It supports user login, session timing, screenshot capture, offline sync, and admin management.

## What this project is
- Employee users can sign in and track work sessions.
- The app captures screenshots during sessions.
- Offline mode stores data locally and syncs later.
- Admins can view users, review screenshots, and see usage stats.

## Main features
- Login and registration
- Session timer and progress tracking
- Screenshot capture and gallery review
- Offline queue and sync service
- Admin dashboard with user directory and stats
- Light/Dark theme switch

## Technologies used
### Frontend
- Electron
- React
- Vite
- Axios

### Backend
- Python
- FastAPI
- SQLAlchemy
- Pydantic
- PostgreSQL
- Uvicorn

## Project structure
```text
employee-tracker/
├── backend/
│   ├── app/
│   │   ├── api/routes/
│   │   ├── core/
│   │   ├── models/
│   │   └── schemas/
│   ├── scripts/
│   ├── requirements.txt
│   ├── run_backend.py
│   └── README_DB.md
└── frontend/
    ├── src/
    │   ├── api/
    │   ├── components/
    │   ├── pages/
    │   ├── services/
    │   └── styles/
    ├── electron/
    ├── scripts/
    ├── package.json
    └── vite.config.js
```

## Setup instructions
### Prerequisites
- Node.js 18+
- Python 3.9+
- PostgreSQL

### 1. Clone the repo
```bash
git clone https://github.com/your-user/employee-tracker.git
cd employee-tracker
```

### 2. Backend setup
```bash
cd backend
python -m venv venv
venv\Scripts\activate
pip install -r requirements.txt
```

### 3. Configure the database
Create `backend/.env`:
```env
DATABASE_URL=postgresql+psycopg2://username:password@localhost:5432/employee_tracker
SECRET_KEY=change-this-secret
HOST=127.0.0.1
PORT=8010
```

### 4. Start the backend
```bash
python run_backend.py
```
Backend runs at `http://127.0.0.1:8010`.

### 5. Frontend setup
Open a new terminal:
```bash
cd frontend
npm install
```

### 6. Run the desktop app
```bash
npm run dev
```
This starts the React dev server and launches Electron.

## Admin setup
If you need admin access after creating a normal user:
```bash
cd backend
venv\Scripts\activate
python scripts/make_admin.py
```
This promotes the first registered user to admin.

## Database notes
- PostgreSQL is required.
- This project is designed for local database setup.
- Other users can run it using their own PostgreSQL instance.

## Implemented functionality
### Frontend services
- TimerService: session timing
- ScreenshotService: desktop capture
- NetworkMonitorService: online/offline detection
- SyncService: offline data sync
- ServiceManager: manage Electron services

### Backend routes
- Auth: login and register
- Tracking: session management
- Screenshots: upload and review
- Admin: user management and stats
- External DB: external database testing

## How the app works
- The frontend runs in Electron and renders the React UI.
- The backend serves API requests and stores data.
- Offline data is saved locally and synced once the network returns.
- Admins can review screenshots and manage users.

## Screenshot instructions
Place screenshots in `docs/screenshots/` and update this file if needed.

Example Markdown:
```md
![Admin Dashboard Screenshot](docs/screenshots/admin-dashboard.png)
```

## GitHub tips
- Replace `your-user` with your GitHub username.
- Add real screenshots under `docs/screenshots/`.
- Keep the README easy to read.

## Possible next improvements
- Add separate `frontend/README.md` and `backend/README.md`
- Add Alembic migrations for DB management
- Add more screenshots for login, tracker, and admin pages

---

If you want, I can also create a dedicated `frontend/README.md` and `backend/README.md`.
