import secrets
from contextlib import AsyncExitStack, asynccontextmanager
from pathlib import Path
from typing import Annotated

import httpx
from fastapi import Depends, FastAPI, Header, HTTPException, Query, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from pydantic import ValidationError

from app.agents import make_provider
from app.config import Settings
from app.conversation import apply_turn, load_turn, public_view
from app.models import (
    EditRequest,
    LoginRequest,
    PortalCreateGrievanceRequest,
    PortalStatusUpdateRequest,
    RegisterUserRequest,
    RevisionRequest,
    Route,
    StartRequest,
    StatusRequest,
    SubmitRequest,
    TurnRequest,
)
from app.storage import Store
from app.stt import LocalWhisperSTT
from app.templates import catalog, missing_fields, normalize
from app.voice import Voice

bearer = HTTPBearer(auto_error=False)


def access_token(credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(bearer)]) -> str:
    if credentials is None or credentials.scheme.lower() != "bearer":
        raise HTTPException(401, "Bearer access token required", headers={"WWW-Authenticate": "Bearer"})
    return credentials.credentials


def create_app(settings: Settings | None = None, provider=None) -> FastAPI:
    settings = settings or Settings.from_env()
    store = Store(settings.database_path)
    if settings.seed_demo:
        store.seed_portal_grievances()
    provider = provider or make_provider(settings)
    local_stt = LocalWhisperSTT(settings.stt_model_path, settings.stt_threads) if settings.stt_model_path else None

    @asynccontextmanager
    async def lifespan(app: FastAPI):
        async with AsyncExitStack() as stack:
            whisper = await stack.enter_async_context(httpx.AsyncClient(
                base_url=settings.whisper_url, trust_env=False, timeout=httpx.Timeout(30, connect=2),
            )) if settings.whisper_url else None
            tts = await stack.enter_async_context(httpx.AsyncClient(
                base_url=settings.pocket_tts_url, trust_env=False, timeout=httpx.Timeout(15, connect=2),
            )) if settings.pocket_tts_url else None
            app.state.voice = Voice(store, provider, settings.provider, whisper, tts, local_stt=local_stt)
            yield

    app = FastAPI(title="Voice Civic Grievance Backend", version="0.1.0",
                  description="Multilingual voice-first civic grievance API and local Whisper STT service.",
                  lifespan=lifespan)
    app.add_middleware(CORSMiddleware, allow_origins=list(settings.cors_origins),
                       allow_methods=["GET", "POST", "PUT"],
                       allow_headers=["Authorization", "Content-Type", "X-Operator-Key"])
    app.state.store = store

    def current_user(token: Annotated[str, Depends(access_token)]) -> dict:
        return store.authenticate_user(token)

    @app.get("/health")
    def health():
        voice: Voice | None = getattr(app.state, "voice", None)
        stt_mode = (
            "whisper-server"
            if settings.whisper_url
            else ("local-ggml" if local_stt and local_stt.is_available() else "disabled")
        )
        return {
            "status": "ok",
            "provider": settings.provider,
            "ai_key_configured": bool(settings.gemini_key or settings.groq_key),
            "simulated": True,
            "fallback_provider": "groq" if settings.provider == "gemini" and settings.groq_key else None,
            "stt_ready": voice.stt_ready() if voice else stt_mode != "disabled",
            "stt_mode": stt_mode,
            "stt_model": Path(settings.stt_model_path).name if settings.stt_model_path else None,
        }

    @app.get("/v1/templates")
    def templates():
        return catalog()

    @app.post("/v1/auth/register", status_code=201)
    def register(request: RegisterUserRequest):
        user, token = store.register_citizen(request)
        return {"user": user, "access_token": token}

    @app.post("/v1/auth/login")
    def login(request: LoginRequest):
        user, token = store.login_user(request)
        return {"user": user, "access_token": token}

    @app.post("/v1/auth/logout")
    def logout(token: Annotated[str, Depends(access_token)]):
        store.logout_user(token)
        return {"status": "ok"}

    @app.get("/v1/auth/me")
    def me(user: Annotated[dict, Depends(current_user)]):
        return {"user": user}

    @app.post("/v1/stt/transcribe")
    async def stt_transcribe(
        request: Request,
        language: Annotated[str, Query(pattern=r"^(auto|en|ta|ml|hi)$")] = "auto",
    ):
        voice: Voice = app.state.voice
        text = await voice.transcribe_audio(request.stream(), request.headers.get("content-type", ""), language)
        return {
            "text": text,
            "language": language,
            "model": Path(settings.stt_model_path).name if settings.stt_model_path else "whisper-server",
            "simulated": False,
        }

    @app.get("/v1/grievances")
    def list_grievances(user: Annotated[dict, Depends(current_user)]):
        return {"grievances": store.list_portal_grievances(user)}

    @app.post("/v1/grievances", status_code=201)
    def create_portal_grievance(
        request: PortalCreateGrievanceRequest,
        user: Annotated[dict, Depends(current_user)],
    ):
        return store.create_portal_grievance(user, request)

    @app.post("/v1/grievances/{tracking_id}/status")
    def update_portal_status(
        tracking_id: str,
        request: PortalStatusUpdateRequest,
        user: Annotated[dict, Depends(current_user)],
    ):
        if user["role"] != "admin":
            raise HTTPException(403, "Department admin access required")
        return store.update_portal_grievance_status(tracking_id, request, admin_user=user)

    @app.post("/v1/sessions", status_code=201)
    def start(request: StartRequest):
        session, token = store.create(request.language)
        return {**public_view(session, settings.provider), "access_token": token}

    @app.get("/v1/sessions/{session_id}")
    def get_session(session_id: str, token: Annotated[str, Depends(access_token)]):
        return public_view(store.get(session_id, token), settings.provider)

    @app.post("/v1/sessions/{session_id}/turns", responses={
        429: {"description": "Gemini quota or rate limit reached; saved draft unchanged"},
        502: {"description": "Gemini configuration or structured output error; saved draft unchanged"},
        503: {"description": "Gemini temporarily unavailable; saved draft unchanged"},
    })
    async def turn(session_id: str, request: TurnRequest, token: Annotated[str, Depends(access_token)]):
        session = load_turn(store, session_id, token, request.expected_revision)
        session = await apply_turn(store, session, request, provider)
        return public_view(session, settings.provider)

    @app.post("/v1/sessions/{session_id}/audio-turns", openapi_extra={
        "requestBody": {"required": True, "content": {
            "audio/wav": {"schema": {"type": "string", "format": "binary"}},
        }},
    })
    async def audio_turn(session_id: str, request: Request, token: Annotated[str, Depends(access_token)],
                         expected_revision: Annotated[int, Query(ge=0)]):
        voice: Voice = app.state.voice
        return await voice.turn(session_id, token, expected_revision, request.stream(),
                                request.headers.get("content-type", ""))

    @app.put("/v1/sessions/{session_id}/draft")
    def edit(session_id: str, request: EditRequest, token: Annotated[str, Depends(access_token)]):
        session = store.get(session_id, token)
        store.check_editable(session, request.expected_revision)
        try:
            session.draft = normalize(request.draft)
        except ValidationError:
            raise HTTPException(422, "Details do not match the selected template; check /v1/templates") from None
        except ValueError as error:
            raise HTTPException(422, str(error)) from None
        session.route = (Route(category=session.draft.category, confidence=1,
                               reason="Citizen selected category through form editing", needs_clarification=False)
                         if session.draft.category else None)
        session.revision += 1
        session.state = "collecting" if missing_fields(session.draft) else "ready"
        store.save(session, request.expected_revision)
        return public_view(session, settings.provider)

    @app.post("/v1/sessions/{session_id}/cancel")
    def cancel(session_id: str, request: RevisionRequest, token: Annotated[str, Depends(access_token)]):
        session = store.get(session_id, token)
        store.check_editable(session, request.expected_revision)
        session.state = "cancelled"
        session.revision += 1
        store.save(session, request.expected_revision)
        return public_view(session, settings.provider)

    @app.post("/v1/sessions/{session_id}/submit")
    def submit(session_id: str, request: SubmitRequest, token: Annotated[str, Depends(access_token)]):
        return store.submit(session_id, token, request.expected_revision)

    @app.get("/v1/grievances/{tracking_id}")
    def track(tracking_id: str, token: Annotated[str, Depends(access_token)]):
        if tracking_id.strip().upper().startswith("CIV-"):
            user = store.authenticate_user(token)
            grievance = store.get_portal_grievance(tracking_id, user)
            if grievance is None:
                raise HTTPException(404, "Session or grievance not found")
            return grievance
        return store.grievance(tracking_id, token)

    @app.post("/v1/operator/grievances/{tracking_id}/status")
    def update_status(tracking_id: str, request: StatusRequest,
                      x_operator_key: Annotated[str | None, Header()] = None):
        if not settings.operator_key or not secrets.compare_digest(x_operator_key or "", settings.operator_key):
            raise HTTPException(403, "Operator access denied")
        return store.status_update(tracking_id, request)

    return app


# Use uvicorn app.main:create_app --factory to avoid side effects on import.
