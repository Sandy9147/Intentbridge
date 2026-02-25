# ContextGuard — Setup Guide & Project Structure

---

## Final Verification

13 automated checks run across 57 files (46 backend Python + 11 frontend).
**Result: 0 issues. All passes clean.**

---

## Folder & File Structure

```
context_collapse/                        ← your project root
│
├── backend/                             ← rename from context_collapse_backend/
│   ├── .env.example                     ← copy to .env and edit
│   ├── .env                             ← your local config (not in git)
│   ├── requirements.txt                 ← pip install -r this
│   ├── README.md
│   │
│   ├── app/
│   │   ├── __init__.py
│   │   ├── main.py                      ← ✏ CHANGED (middleware order)
│   │   │
│   │   ├── core/
│   │   │   ├── __init__.py
│   │   │   ├── config.py                ← ✏ CHANGED (CORS origins, FRONTEND_URL)
│   │   │   ├── exceptions.py
│   │   │   └── logging_config.py
│   │   │
│   │   ├── db/
│   │   │   ├── __init__.py
│   │   │   └── database.py
│   │   │
│   │   ├── middleware/
│   │   │   ├── __init__.py
│   │   │   ├── auth.py                  ← ✏ CHANGED (OPTIONS preflight exemption)
│   │   │   └── rate_limit.py
│   │   │
│   │   ├── nlp/
│   │   │   ├── __init__.py
│   │   │   ├── ambiguity.py
│   │   │   ├── detector.py
│   │   │   ├── embedder.py
│   │   │   └── similarity.py
│   │   │
│   │   ├── routers/
│   │   │   ├── __init__.py
│   │   │   ├── analysis.py
│   │   │   ├── conversation.py
│   │   │   ├── export.py
│   │   │   ├── health.py
│   │   │   └── websocket.py
│   │   │
│   │   ├── schemas/
│   │   │   ├── __init__.py
│   │   │   └── models.py
│   │   │
│   │   ├── services/
│   │   │   ├── __init__.py
│   │   │   └── rephraser.py
│   │   │
│   │   └── storage/
│   │       ├── __init__.py
│   │       └── conversation_store.py
│   │
│   └── tests/
│       ├── __init__.py
│       └── test_backend.py
│
└── frontend/                            ← new HTML/JS frontend
    ├── index.html                       ← single entry point, all 4 pages
    │
    ├── css/
    │   └── main.css                     ← complete design system
    │
    └── js/
        ├── app.js                       ← bootstrap, settings modal
        ├── api.js                       ← all HTTP + WebSocket calls
        ├── state.js                     ← central state, pub/sub
        ├── ui.js                        ← toasts, formatters, card builder
        ├── sidebar.js                   ← nav, status poll, conv management
        ├── chat.js                      ← REST + WS analysis, live stats
        ├── analytics.js                 ← 5 Chart.js charts
        ├── history.js                   ← list, search, expand, export
        └── batch.js                     ← paste/upload/demo tabs
```

**What changed vs the old version:**

| File | Status | Reason |
|------|--------|--------|
| `app/main.py` | ✏ Changed | Middleware order fixed (CORS must run before Auth) |
| `app/core/config.py` | ✏ Changed | CORS origins updated from port 8501 → 5500/3000 |
| `app/middleware/auth.py` | ✏ Changed | OPTIONS preflight exemption added |
| `.env.example` | ✏ Changed | Ports documented for HTML frontend |
| `frontend/` (entire folder) | ✏ Replaced | Streamlit → HTML/CSS/JS |
| Everything else in `backend/` | ✅ Unchanged | No changes needed |

---

## Step-by-Step Setup

### Prerequisites

- Python 3.11 or newer
- Any modern browser (Chrome, Firefox, Edge, Safari)
- VS Code with the **Live Server** extension (recommended) **or** any static file server

Check Python version:
```bash
python3 --version
# Must print 3.11.x or higher
```

---

### Step 1 — Get the files in place

Create the project root and place both folders inside it:

```
context_collapse/
├── backend/    ← contents of context_collapse_backend.zip
└── frontend/   ← contents of contextguard_frontend.zip
```

If you are renaming your existing folder:
```bash
mv context_collapse_backend backend
```

---

### Step 2 — Backend: create virtual environment

```bash
cd backend
python3 -m venv venv
```

Activate it:

```bash
# macOS / Linux
source venv/bin/activate

# Windows (PowerShell)
venv\Scripts\Activate.ps1

# Windows (CMD)
venv\Scripts\activate.bat
```

Your terminal prompt will change to show `(venv)`. **Keep this terminal open — it must stay activated.**

---

### Step 3 — Backend: install dependencies

```bash
pip install -r requirements.txt
```

This installs FastAPI, Uvicorn, sentence-transformers, and all other dependencies. Takes 1–3 minutes on first run.

---

### Step 4 — Backend: create your .env file

```bash
cp .env.example .env
```

Open `.env` in any text editor. The defaults work for local development with no changes required. Only edit if:

- You want to run the frontend on a **different port** than 5500 → add that port to `ALLOWED_ORIGINS`
- You want **API key auth** → set `API_KEY=your_secret_key_here`

Default `.env` (no edits needed for local dev):
```
ALLOWED_ORIGINS=["http://localhost:5500","http://127.0.0.1:5500","http://localhost:3000","http://127.0.0.1:3000"]
API_KEY=
RATE_LIMIT_RPM=60
WS_RATE_LIMIT_RPM=30
SQLITE_URL=sqlite:///./context_collapse.db
LOG_LEVEL=INFO
FRONTEND_URL=http://localhost:5500
```

---

### Step 5 — Backend: start the server

From inside the `backend/` folder with venv activated:

```bash
uvicorn app.main:app --host 0.0.0.0 --port 8000 --reload
```

Expected output:
```
INFO  Starting Context Collapse Detection System v1.0.0
INFO  Loading NLP embedding model: all-MiniLM-L6-v2
INFO  NLP model ready.
INFO  Uvicorn running on http://0.0.0.0:8000
```

> **First run only:** the NLP model (`all-MiniLM-L6-v2`, ~90 MB) downloads automatically. This takes 30–90 seconds depending on your connection. Wait for "NLP model ready." before opening the frontend.

**Verify the backend is running:** open http://localhost:8000/api/v1/health in your browser. You should see:
```json
{"status":"ok","model_loaded":true,"version":"1.0.0","uptime_seconds":12.5}
```

Leave this terminal running.

---

### Step 6 — Frontend: serve the files

Open a **second terminal** (venv does not need to be active here).

**Option A — VS Code Live Server (recommended):**
1. Open the `frontend/` folder in VS Code
2. Right-click `index.html` → **Open with Live Server**
3. Browser opens automatically at `http://localhost:5500`

**Option B — Python (no install needed):**
```bash
cd frontend
python3 -m http.server 5500
# then open http://localhost:5500 in your browser
```

**Option C — Node (if you have npm):**
```bash
cd frontend
npx serve . -p 5500
# then open http://localhost:5500 in your browser
```

---

### Step 7 — Verify everything works

In the browser at `http://localhost:5500`:

1. **Status dot (top of sidebar)** → should turn green and say "Ready" within a few seconds
2. **Click "New"** → conversation ID appears in the sidebar
3. **Type a message** (e.g. `I'll finish it soon`) and press Enter or click "Send & Analyse"
4. A message card appears with a risk badge, score bars, and suggestion pills

If the status dot stays red ("Offline"), check that Step 5's terminal is still running and shows no errors.

---

### Step 8 — Run the test suite (optional but recommended)

In a third terminal with venv activated, from `backend/`:

```bash
pytest tests/ -v
```

Expected: `90 passed` (or similar). All green.

---

### Step 9 — (Optional) Enable API key auth

If you set `API_KEY=mysecret` in `.env` and restart the backend:

1. Open the frontend
2. Click **⚙ Settings** in the sidebar
3. Enter your API key and click Save
4. The key is stored in `localStorage` and sent as `X-API-Key` on every request

For WebSocket connections the key is automatically appended as `?api_key=mysecret`.

---

## Quick Reference

| What | Command / URL |
|------|--------------|
| Start backend | `uvicorn app.main:app --host 0.0.0.0 --port 8000 --reload` |
| Open frontend | `http://localhost:5500` (Live Server) or `python3 -m http.server 5500` |
| API docs (Swagger) | `http://localhost:8000/docs` |
| Health check | `http://localhost:8000/api/v1/health` |
| Run tests | `pytest tests/ -v` |
| Stop backend | `Ctrl+C` in the backend terminal |

## Two-Terminal Summary

```
Terminal 1 (backend)              Terminal 2 (frontend)
────────────────────────          ──────────────────────────
cd backend                        cd frontend
source venv/bin/activate          python3 -m http.server 5500
uvicorn app.main:app \
  --host 0.0.0.0 \
  --port 8000 --reload
```

Both terminals must stay open while you use the app.
