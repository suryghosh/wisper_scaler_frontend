# JanVaani — Voice-First Civic Services

An accessible, multilingual civic grievance reporting and department operations portal combining:

- **Frontend (`src/`):** TanStack Start, React, Vite, and IndexedDB / `localStorage` offline fallback.
- **Backend & Agents (`backend_and_agents/`):** FastAPI, SQLite persistence, role- and department-scoped auth, and structured complaint routing/extraction.
- **Local Whisper STT (`models/`):** `GL3MON/whisper-large-v3-code-switch-lora` (`ggml/ggml-large-v3-code-switch-q5_0-mixed.bin`) executed locally via `pywhispercpp` on CPU.

## Running Locally

1. **Start the FastAPI backend + local Whisper STT (`http://127.0.0.1:8000`):**
   ```powershell
   cd backend_and_agents
   .\.venv\Scripts\python.exe -m uvicorn app.main:create_app --factory --host 127.0.0.1 --port 8000
   ```
2. **Start the Vite frontend (`http://localhost:8080`):**
   ```powershell
   npm install
   npm run dev
   ```
   Vite proxies `/api/*` requests directly to `http://127.0.0.1:8000`.

## Verification

- **Backend (`backend_and_agents/`):** `.\.venv\Scripts\python.exe -m pytest`
- **Frontend:** `npm test`, `npm run lint`, `npm run build`
