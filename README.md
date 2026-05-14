# Ultrion DMS

Enterprise AI Document Management System with full authentication.

## Backend (FastAPI + MongoDB)

```bash
cd backend
python -m pip install -r requirements.txt
# Configure backend/.env (MONGO_URL, JWT_SECRET, etc.)
python -m uvicorn app.main:app --reload --port 8000
```

Swagger UI: <http://localhost:8000/docs>

### Auth endpoints

| Method | Route               | Description                |
| ------ | ------------------- | -------------------------- |
| POST   | `/api/auth/signup`  | Create account (role: employee) |
| POST   | `/api/auth/login`   | Login, returns JWT + user  |
| GET    | `/api/auth/me`      | Current user (Bearer JWT)  |

## Frontend (Vite + React 19 + Zustand + React Query)

```bash
cd frontend
npm install
# Optional: copy frontend/.env.example to frontend/.env to override VITE_API_URL
npm run dev
```

App: <http://localhost:3000>

The frontend persists the JWT in `localStorage`, attaches it to every request via an Axios interceptor, hydrates the session on refresh by calling `/api/auth/me`, and redirects unauthenticated users back to the auth view.




# Terminal 1 — backend
cd backend
python -m uvicorn app.main:app --reload --port 8000
# Swagger: http://localhost:8000/docs

# Terminal 2 — frontend
cd frontend
npm run dev
# App: http://localhost:3000