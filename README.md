# JanVaani — Voice-First Civic Services

**JanVaani** is an accessible, multilingual civic grievance reporting and department operations platform designed for code-switched Indian speech (**Tamil + English**, **Malayalam + English**, **Hindi + English**, and **English**). It pairs a **TanStack Start / React** frontend with a **FastAPI + SQLite** backend and a local quantized **Whisper Large V3 Code-Switch** speech-to-text checkpoint (`GL3MON/whisper-large-v3-code-switch-lora`).

---

## Demo Video

Watch the walkthrough on YouTube: [https://youtu.be/J-Lxw28GF5w](https://youtu.be/J-Lxw28GF5w)

---

## Key Capabilities

- **Citizen Portal (`src/components/civic/citizen.tsx`)**
  - Citizen sign-up and sign-in with per-user grievance isolation (`My Grievances` shows only the logged-in citizen's reports).
  - Voice-first and text-fallback reporting (`Tap to Speak` captures microphone audio, converts it in-browser to mono `16 kHz` `16-bit` PCM WAV, and transcribes via the local Whisper GGML model; falls back to browser speech recognition or typed/demo inputs when offline).
  - Guided 5-step intake (`Initiate → Understand → Details → Confirm → Registered`) with mandatory explicit citizen confirmation before any grievance is stored.
  - Multilingual interface switcher (`EN`, `தமிழ்`, `മലയാളം`, `हिंदी`), **Large Text / Senior Mode**, and text-to-speech playback for status updates.
- **Department Admin Portal (`src/components/civic/official.tsx`)**
  - Role- and department-scoped authentication: **All Departments - Admin** views every complaint across all citizens and departments, while individual department admins (`Municipal Sanitation`, `Water Supply & Drainage`, `Roads & PWD`, `Electricity Board`, `Public Health`) see and manage only their own department's queue.
  - Real-time KPI cards, department/language breakdown charts, searchable/filterable queue, transcript & translation review drawer, and chronological audit-trail updates synced back to the citizen tracker.
- **Dual-Layer Persistence (`src/services/civicApi.ts` + `backend_and_agents/app/storage.py`)**
  - Persists users, auth sessions, grievances, and audit history in SQLite (`backend_and_agents/data/civic.sqlite3`) when the backend is running, mirrored with browser **IndexedDB** (`janvaani-db`) + `localStorage` cross-tab sync for offline resilience.

---

## End-to-End Workflow

```text
Citizen Browser (http://localhost:8080)
  │
  ├─ 1. Sign up / Sign in ──────────────► POST /api/v1/auth/register | /login
  │
  ├─ 2. Mic audio ──► src/lib/wav.ts (16 kHz mono 16-bit PCM WAV)
  │                    └──► POST /api/v1/stt/transcribe
  │                          └──► FastAPI (127.0.0.1:8000)
  │                                └──► pywhispercpp ──► models/ggml/ggml-large-v3-code-switch-q5_0-mixed.bin
  │
  ├─ 3. Review extracted fields & explicitly Confirm
  │                    └──► POST /api/v1/grievances (confirmed: true) ──► SQLite portal_grievances
  │
  └─ 4. Department Admin signs in ──────► GET /api/v1/grievances (scoped by department)
                       └──► POST /api/v1/grievances/{tracking_id}/status
                             └──► Citizen Tracker receives updated status & audit trail
```

---

## Project Structure

```text
.
├── src/                        # TanStack Start + React + Vite frontend
│   ├── components/civic/       # Citizen portal, Department Admin portal, shared widgets
│   ├── hooks/                  # Auth, grievance sync, and voice recording hooks
│   ├── lib/                    # 16 kHz WAV encoder (wav.ts) and error utilities
│   ├── routes/                 # File-based routes (__root.tsx, index.tsx)
│   ├── services/               # Centralized API client (civicApi.ts) & IndexedDB (civicDb.ts)
│   └── test/                   # Vitest unit & routing tests
├── backend_and_agents/         # FastAPI backend, SQLite store, agents, and STT/TTS bridges
│   ├── app/                    # main.py, config.py, models.py, storage.py, stt.py, voice.py, agents.py
│   ├── docs/                   # Backend design & voice pipeline docs
│   ├── scripts/                # Optional Linux whisper-server / Pocket TTS launch scripts
│   ├── tests/                  # Pytest suite + WAV audio fixtures
│   └── Dockerfile              # FastAPI backend container image
├── models/                     # Local Whisper STT model weights (excluded from Git; optional)
│   └── ggml/ggml-large-v3-code-switch-q5_0-mixed.bin
├── docker-compose.yml          # Single-command full-stack launch (frontend :3000 + backend)
├── Dockerfile                  # Production frontend SSR + /api proxy container image
├── .env.example                # Optional root environment template (not required to start)
├── vite.config.ts              # Vite config + /api proxy to http://127.0.0.1:8000
└── package.json
```

---

## Quick Start with Docker (Recommended)

Start the entire full-stack application (`frontend` + `backend`) with a single command — **no `.env` file or secret API keys are required**:

```bash
git clone https://github.com/suryghosh/wisper_scaler_frontend.git
cd wisper_scaler_frontend
docker compose up --build
```

Once running, open **http://localhost:3000/** in your browser to see the main JanVaani screen:

- All `/api/*` requests from `http://localhost:3000` are proxied internally by the production frontend server (`src/server.ts`) to the FastAPI backend container (`http://backend:8000`).
- No OpenAI, Gemini, or Groq keys are needed (`AI_PROVIDER=mock` by default). The header status badge clearly displays `AI key not set (local mode)` while running local deterministic routing and SQLite persistence.
- Optional configuration variables are documented in [`.env.example`](.env.example).

---

## Prerequisites (Manual Local Setup)

- **Node.js** `20+` (tested with `v22.23.0`) and **npm**
- **Python** `3.11+` (tested with `3.12.3`) and **[uv](https://docs.astral.sh/uv/)** (or `pip`)
- **Hugging Face CLI** (`huggingface_hub`) or **Git LFS** to download the `1.08 GB` Whisper GGML model

---

## Setup Guide

### 1. Clone the repository

```bash
git clone https://github.com/suryghosh/wisper_scaler_frontend.git
cd wisper_scaler_frontend
```

### 2. Download the Whisper STT Model (`models/`)

The `models/` directory is excluded from Git because `ggml-large-v3-code-switch-q5_0-mixed.bin` is **1.08 GB**. Download the model from Hugging Face:

- **Model repository:** https://huggingface.co/GL3MON/whisper-large-v3-code-switch-lora

**Option A — Using Hugging Face CLI (Recommended):**

```bash
pip install -U huggingface_hub
hf download GL3MON/whisper-large-v3-code-switch-lora --local-dir models
```

_(If using an older `huggingface_hub` version, run `huggingface-cli download GL3MON/whisper-large-v3-code-switch-lora --local-dir models`.)_

**Option B — Using Git LFS:**

```bash
git lfs install
git clone https://huggingface.co/GL3MON/whisper-large-v3-code-switch-lora models
```

**Option C — Direct GGML checkpoint download only:**

Download `ggml/ggml-large-v3-code-switch-q5_0-mixed.bin` directly from:
https://huggingface.co/GL3MON/whisper-large-v3-code-switch-lora/resolve/main/ggml/ggml-large-v3-code-switch-q5_0-mixed.bin?download=true
and place it at:

```text
models/ggml/ggml-large-v3-code-switch-q5_0-mixed.bin
```

Verify the SHA-256 checksum (`6806e7a9ee63aaa1930dd329812863335fe623295572d68888cbc5b9574e24c5`):

```powershell
# Windows PowerShell
(Get-FileHash models/ggml/ggml-large-v3-code-switch-q5_0-mixed.bin -Algorithm SHA256).Hash.ToLower()
```

```bash
# Linux / macOS
sha256sum models/ggml/ggml-large-v3-code-switch-q5_0-mixed.bin
```

### 3. Set Up and Run the Backend (`backend_and_agents/`)

```powershell
cd backend_and_agents

# Create Python 3.12 virtual environment and install locked dependencies + pywhispercpp
uv venv --python 3.12 .venv
uv pip sync --python .venv/Scripts/python.exe requirements.lock.txt
uv pip install --python .venv/Scripts/python.exe --only-binary :all: pywhispercpp
```

_(On Linux/macOS, replace `.venv/Scripts/python.exe` with `.venv/bin/python`.)_

Create `backend_and_agents/.env` from `.env.example`:

```dotenv
AI_PROVIDER=mock
DATABASE_PATH=data/civic.sqlite3
CORS_ORIGINS=http://localhost:8080,http://127.0.0.1:8080
STT_THREADS=4
# Optional: defaults automatically to ../models/ggml/ggml-large-v3-code-switch-q5_0-mixed.bin
STT_MODEL_PATH=
# Set to true to pre-populate 6 sample complaints on an empty database, or false to start with 0 complaints
SEED_DEMO=false
```

Start the FastAPI backend on `http://127.0.0.1:8000`:

```powershell
# From backend_and_agents/
.\.venv\Scripts\python.exe -m uvicorn app.main:create_app --factory --host 127.0.0.1 --port 8000
```

Verify backend + Whisper STT readiness at `http://127.0.0.1:8000/health` — it should report `"stt_ready": true`, `"stt_mode": "local-ggml"`, and `"stt_model": "ggml-large-v3-code-switch-q5_0-mixed.bin"`.

### 4. Set Up and Run the Frontend

Open a second terminal at the repository root:

```bash
npm install --legacy-peer-deps
npm run dev
```

Open **http://localhost:8080/** in your browser. Vite proxies all `/api/*` requests to `http://127.0.0.1:8000`.

---

## Seeded Demo Accounts

Both SQLite and the browser IndexedDB store initialize with these demo accounts (and you can also register new citizen accounts directly in the UI):

### Citizens

| Name           | Email / Identifier   | Password     | Ward                |
| -------------- | -------------------- | ------------ | ------------------- |
| Meera Krishnan | `meera@citizen.demo` | `citizen123` | Anna Nagar, Chennai |
| Arun Nair      | `arun@citizen.demo`  | `citizen123` | Ward 12, Kochi      |
| Rohan Sharma   | `rohan@citizen.demo` | `citizen123` | Sector 4, Gurugram  |

### Department Admins

| Department                | Officer ID  | Password   | Admin Name    | Scope                        |
| ------------------------- | ----------- | ---------- | ------------- | ---------------------------- |
| `All Departments - Admin` | `ADMIN-001` | `admin123` | Ananya Sharma | All departments              |
| `Municipal Sanitation`    | `SAN-001`   | `san123`   | Kavitha Nair  | Municipal Sanitation only    |
| `Water Supply & Drainage` | `WSD-001`   | `wsd123`   | Rajesh Verma  | Water Supply & Drainage only |
| `Roads & PWD`             | `PWD-001`   | `pwd123`   | Suresh Babu   | Roads & PWD only             |
| `Electricity Board`       | `ELC-001`   | `elc123`   | Priya Menon   | Electricity Board only       |
| `Public Health`           | `PHL-001`   | `phl123`   | Dr. Arjun Rao | Public Health only           |

---

## Verification & Testing

**Backend (`backend_and_agents/`):**

```powershell
cd backend_and_agents
.\.venv\Scripts\python.exe -m pytest
```

**Frontend (repo root):**

```bash
npx tsc --noEmit
npm test
npm run lint
npm run build
```
