import os
import re
from dataclasses import dataclass
from pathlib import Path

from dotenv import load_dotenv

DEFAULT_GGML_MODEL = Path(__file__).resolve().parents[2] / "models" / "ggml" / "ggml-large-v3-code-switch-q5_0-mixed.bin"


def _default_stt_model_path() -> str:
    env_path = os.getenv("STT_MODEL_PATH", "").strip()
    if env_path:
        return env_path
    return str(DEFAULT_GGML_MODEL) if DEFAULT_GGML_MODEL.is_file() else ""


@dataclass(frozen=True)
class Settings:
    database_path: str = "data/civic.sqlite3"
    provider: str = "mock"
    gemini_key: str = ""
    gemini_model: str = ""
    groq_key: str = ""
    groq_model: str = "openai/gpt-oss-20b"
    operator_key: str = ""
    cors_origins: tuple[str, ...] = ()
    whisper_url: str = ""
    pocket_tts_url: str = ""
    stt_model_path: str = ""
    stt_threads: int = 4
    seed_demo: bool = False

    @classmethod
    def from_env(cls):
        load_dotenv()
        threads_raw = os.getenv("STT_THREADS", "4").strip()
        stt_threads = max(1, min(16, int(threads_raw))) if threads_raw.isdigit() else 4
        settings = cls(
            database_path=os.getenv("DATABASE_PATH", "data/civic.sqlite3"),
            provider=os.getenv("AI_PROVIDER", "mock"),
            gemini_key=os.getenv("GEMINI_API_KEY", ""),
            gemini_model=os.getenv("GEMINI_MODEL", ""),
            groq_key=os.getenv("GROQ_API_KEY", ""),
            groq_model=os.getenv("GROQ_MODEL", "openai/gpt-oss-20b"),
            operator_key=os.getenv("OPERATOR_API_KEY", ""),
            cors_origins=tuple(x.strip() for x in os.getenv("CORS_ORIGINS", "").split(",") if x.strip()),
            whisper_url=os.getenv("WHISPER_URL", "").strip().rstrip("/"),
            pocket_tts_url=os.getenv("POCKET_TTS_URL", "").strip().rstrip("/"),
            stt_model_path=_default_stt_model_path(),
            stt_threads=stt_threads,
            seed_demo=os.getenv("SEED_DEMO", "").strip().lower() in {"1", "true", "yes"},
        )
        if settings.provider not in {"mock", "gemini"}:
            raise ValueError("AI_PROVIDER must be mock or gemini")
        if settings.provider == "gemini" and (
            not settings.gemini_key or not re.fullmatch(r"[A-Za-z0-9._-]+", settings.gemini_model)
        ):
            raise ValueError("Gemini mode requires GEMINI_API_KEY and a valid GEMINI_MODEL identifier")
        if settings.groq_key and not re.fullmatch(r"[A-Za-z0-9_-]+(?:/[A-Za-z0-9._-]+)?", settings.groq_model):
            raise ValueError("Groq fallback requires a valid GROQ_MODEL identifier")
        return settings
