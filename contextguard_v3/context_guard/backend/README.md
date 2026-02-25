# ContextGuard — Context Collapse Detection System

Detects semantic ambiguity and context collapse in conversations **before** misunderstandings occur.

## Project Structure

```
context_guard/
├── backend/
│   ├── .env.example             # Copy to .env and configure
│   ├── requirements.txt         # pip install -r this
│   ├── README.md
│   ├── app/
│   │   ├── __init__.py
│   │   ├── main.py              # FastAPI app factory + lifespan
│   │   ├── core/
│   │   │   ├── __init__.py
│   │   │   ├── config.py        # All settings (env-overridable)
│   │   │   ├── exceptions.py    # Custom exceptions + handlers
│   │   │   └── logging_config.py
│   │   ├── db/
│   │   │   ├── __init__.py
│   │   │   └── database.py      # SQLite persistence layer
│   │   ├── middleware/
│   │   │   ├── __init__.py
│   │   │   ├── auth.py          # API key auth (OPTIONS-aware)
│   │   │   └── rate_limit.py    # Sliding-window rate limiter
│   │   ├── nlp/
│   │   │   ├── __init__.py
│   │   │   ├── ambiguity.py     # Vague-word detection (regex + IGNORECASE)
│   │   │   ├── detector.py      # Risk verdict (low/medium/high)
│   │   │   ├── embedder.py      # SentenceTransformer singleton
│   │   │   └── similarity.py    # Cosine similarity vs context window
│   │   ├── routers/
│   │   │   ├── __init__.py
│   │   │   ├── analysis.py      # POST /conversations/{id}/analyse + batch
│   │   │   ├── conversation.py  # CRUD for conversation sessions
│   │   │   ├── export.py        # GET /conversations/{id}/export (JSON/CSV)
│   │   │   ├── health.py        # GET /health
│   │   │   └── websocket.py     # WS /ws/{id} real-time analysis
│   │   ├── schemas/
│   │   │   ├── __init__.py
│   │   │   └── models.py        # All Pydantic v2 request/response models
│   │   ├── services/
│   │   │   ├── __init__.py
│   │   │   └── rephraser.py     # Concrete rephrase suggestions
│   │   └── storage/
│   │       ├── __init__.py
│   │       └── conversation_store.py  # In-memory store + SQLite sync
│   └── tests/
│       ├── __init__.py
│       └── test_backend.py      # 90 test cases (mocked NLP)
│
└── frontend/
    ├── index.html               # Single-page app entry point
    ├── css/
    │   └── main.css             # Complete design system
    └── js/
        ├── app.js               # Bootstrap, settings modal
        ├── api.js               # All HTTP + WebSocket calls
        ├── state.js             # Central state with pub/sub
        ├── ui.js                # Toasts, formatters, card builder
        ├── sidebar.js           # Nav, status poll, conversation CRUD
        ├── chat.js              # REST + WebSocket analysis, live stats
        ├── analytics.js         # 5 Chart.js charts
        ├── history.js           # List, search, expand, export
        └── batch.js             # Paste / Upload / Demo tabs
```

## Quickstart

### 1. Backend

```bash
cd backend
python3 -m venv venv
source venv/bin/activate        # Windows: venv\Scripts\activate
pip install -r requirements.txt
cp .env.example .env
uvicorn app.main:app --host 0.0.0.0 --port 8000 --reload
```

Wait for **"NLP model ready."** before opening the frontend (first run downloads ~90 MB model).

### 2. Frontend

```bash
cd frontend
python3 -m http.server 5500
# then open http://localhost:5500
```

Or use VS Code Live Server: right-click `index.html` → Open with Live Server.

## API Endpoints

| Method    | Path                                      | Description                  |
|-----------|-------------------------------------------|------------------------------|
| GET       | `/api/v1/health`                          | Health check + uptime        |
| POST      | `/api/v1/conversations`                   | Create conversation          |
| GET       | `/api/v1/conversations`                   | List all conversations       |
| GET       | `/api/v1/conversations/{id}`              | Get conversation + messages  |
| DELETE    | `/api/v1/conversations/{id}`              | Delete conversation          |
| POST      | `/api/v1/conversations/batch-analyse`     | Batch analysis               |
| POST      | `/api/v1/conversations/{id}/analyse`      | Single message analysis      |
| GET       | `/api/v1/conversations/{id}/export`       | Export JSON or CSV           |
| WebSocket | `/api/v1/ws/{id}?api_key=<key>`           | Real-time analysis           |

API docs (Swagger): http://localhost:8000/docs

## WebSocket Protocol

Connect: `ws://localhost:8000/api/v1/ws/{conversation_id}`

Server events:
- `{"event": "connected", "conversation_id": "..."}` — on connect
- `{"event": "analysis", "data": {...}}` — full AnalysisResult per message
- `{"event": "error", "code": 4004, "detail": "..."}` — on error

Client sends:
```json
{"text": "I'll finish it soon.", "speaker": "A"}
```

## Authentication

Set `API_KEY=your-secret` in `.env` to require `X-API-Key` header on all requests.
Leave empty to disable auth (development mode).

WebSocket auth: pass key as `?api_key=your-secret` query param.

## Environment Variables

| Variable            | Default                    | Description                        |
|---------------------|----------------------------|------------------------------------|
| `ALLOWED_ORIGINS`   | `["http://localhost:5500","http://127.0.0.1:5500","http://localhost:3000","http://127.0.0.1:3000"]` | CORS origins |
| `API_KEY`           | `""`                       | Auth key (empty = disabled)        |
| `RATE_LIMIT_RPM`    | `60`                       | HTTP requests/min per IP           |
| `WS_RATE_LIMIT_RPM` | `30`                       | WS messages/min per connection     |
| `SQLITE_URL`        | `sqlite:///./context_collapse.db` | Database path             |
| `LOG_LEVEL`         | `INFO`                     | INFO or DEBUG                      |
| `FRONTEND_URL`      | `http://localhost:5500`    | Shown in startup log               |

## Running Tests

```bash
cd backend
source venv/bin/activate
pytest tests/ -v
# Expected: 90 passed
```
