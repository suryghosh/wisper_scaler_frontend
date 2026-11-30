"""Bounded WAV input and local whisper.cpp inference."""
import asyncio
import io
import wave
from asyncio import Lock
from collections.abc import AsyncIterable
from pathlib import Path

import httpx
import numpy as np
from fastapi import HTTPException

from app.models import Language

SAMPLE_RATE = 16_000
MAX_FRAMES = 30 * SAMPLE_RATE
MAX_WAV_BYTES = MAX_FRAMES * 2 + 4096


class LocalWhisperSTT:
    """In-process whisper.cpp inference backed by the local GGML model file."""

    def __init__(self, model_path: str, n_threads: int = 4):
        self.model_path = model_path
        self.n_threads = n_threads
        self._model = None

    def is_available(self) -> bool:
        return bool(self.model_path) and Path(self.model_path).is_file()

    def _get_model(self):
        if self._model is None:
            if not self.is_available():
                raise FileNotFoundError(f"Whisper GGML model not found at {self.model_path}")
            from pywhispercpp.model import Model

            self._model = Model(
                self.model_path,
                n_threads=self.n_threads,
                print_realtime=False,
                print_progress=False,
            )
        return self._model

    def transcribe_sync(self, audio: bytes, language: str = "auto") -> str:
        with wave.open(io.BytesIO(audio), "rb") as wav:
            pcm = wav.readframes(wav.getnframes())
        samples = np.frombuffer(pcm, dtype=np.int16).astype(np.float32) / 32768.0
        params: dict[str, object] = {"no_timestamps": False, "n_threads": self.n_threads}
        if language and language != "auto":
            params["language"] = language
        segments = self._get_model().transcribe(samples, **params)
        return " ".join(segment.text.strip() for segment in segments if segment.text.strip()).strip()


async def read_wav(chunks: AsyncIterable[bytes], content_type: str) -> tuple[bytes, int]:
    content_type = content_type.partition(";")[0].strip().lower()
    if content_type != "audio/wav":
        raise HTTPException(415, "Send an audio/wav request body")

    audio = bytearray()
    async for chunk in chunks:
        if len(audio) + len(chunk) > MAX_WAV_BYTES:
            raise HTTPException(413, "Audio turns are limited to 30 seconds")
        audio.extend(chunk)

    try:
        with wave.open(io.BytesIO(audio), "rb") as wav:
            if (wav.getnchannels(), wav.getsampwidth(), wav.getframerate()) != (1, 2, SAMPLE_RATE):
                raise HTTPException(422, "Audio must be mono 16 kHz 16-bit PCM WAV")
            frames = wav.getnframes()
            if frames > MAX_FRAMES:
                raise HTTPException(413, "Audio turns are limited to 30 seconds")
            if not frames or len(wav.readframes(frames)) != frames * 2:
                raise HTTPException(422, "WAV audio is empty or incomplete")
    except (wave.Error, EOFError) as error:
        raise HTTPException(422, "Invalid PCM WAV audio") from error
    return bytes(audio), frames


async def transcribe(client: httpx.AsyncClient, lock: Lock, audio: bytes, frames: int, language: Language) -> str:
    # Match the neighboring CPU benchmark: 50 encoder positions per second plus two seconds of padding.
    frames_per_position = SAMPLE_RATE // 50
    audio_ctx = min(1500, (frames + frames_per_position - 1) // frames_per_position + 100)
    # whisper-server serializes inference. Bound work here so requests do not pile up there.
    if lock.locked():
        raise HTTPException(503, "Speech recognition is busy", headers={"Retry-After": "1"})
    async with lock:
        try:
            response = await client.post("/inference", files={
                "file": ("turn.wav", audio, "audio/wav"),
                "vad": (None, "true"),
                "language": (None, language),
                "audio_ctx": (None, str(audio_ctx)),
                "vad_samples_overlap": (None, "0"),
                "response_format": (None, "json"),
                # Segment timestamps help Whisper stop decoding short clips. JSON returns text only.
                "no_timestamps": (None, "false"),
                "best_of": (None, "1"),
                "beam_size": (None, "1"),
                "temperature_inc": (None, "0"),
            })
            response.raise_for_status()
            transcript = response.json()
        except httpx.RequestError as error:
            raise HTTPException(503, "Speech recognition is unavailable") from error
        except (httpx.HTTPStatusError, ValueError) as error:
            raise HTTPException(502, "Speech recognition failed") from error

    if not isinstance(transcript, dict) or not isinstance(transcript.get("text"), str):
        raise HTTPException(502, "Invalid speech recognition response")
    return transcript["text"].strip()


async def transcribe_local(local_stt: LocalWhisperSTT, lock: Lock, audio: bytes, language: str = "auto") -> str:
    if not local_stt.is_available():
        raise HTTPException(503, "Local Whisper model file is unavailable")
    if lock.locked():
        raise HTTPException(503, "Speech recognition is busy", headers={"Retry-After": "1"})
    async with lock:
        try:
            return await asyncio.to_thread(local_stt.transcribe_sync, audio, language)
        except Exception as error:
            raise HTTPException(502, "Local speech recognition failed") from error
