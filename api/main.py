import asyncio
import logging
import os
import re
import sqlite3
from collections import deque
from contextlib import asynccontextmanager
from io import BytesIO
from pathlib import Path
from time import monotonic

from fastapi import FastAPI, HTTPException, Request
from fastapi.responses import JSONResponse
from PIL import Image, UnidentifiedImageError
from python_multipart.exceptions import MultipartParseError
from starlette.datastructures import UploadFile
from starlette.formparsers import MultiPartException, MultiPartParser
from starlette.requests import ClientDisconnect

from detector import Detector
from feedback import Sample, save

MAX_BYTES = 3 * 1024 * 1024
MAX_BODY = MAX_BYTES + 16384
MAX_PIXELS = 12_000_000
TIMEOUT = 6
PER_MINUTE = 30
logger = logging.getLogger(__name__)


class MemoryForm(MultiPartParser):
    # Even the largest permitted request must stay in memory.
    spool_max_size = MAX_BODY + 1


@asynccontextmanager
async def lifespan(app: FastAPI):
    app.state.detector = None
    app.state.attempts = deque()
    app.state.feedback_attempts = deque()
    app.state.feedback_lock = asyncio.Lock()
    app.state.worker = None
    if path := os.getenv("AGARISNAP_MODEL"):
        try:
            review = os.getenv("AGARISNAP_REVIEW")
            app.state.detector = Detector(Path(path), Path(review) if review else None)
        except Exception:  # noqa: BLE001 - model loading must not take down health or manual mode
            logger.error("Detector unavailable. Check model paths and checksums.")
    yield


app = FastAPI(title="AgariSnap", docs_url=None, redoc_url=None, openapi_url=None, lifespan=lifespan)


@app.middleware("http")
async def no_store(request, call_next):
    response = await call_next(request)
    response.headers["Cache-Control"] = "no-store"
    return response


@app.get("/api/health")
async def health():
    return {"status": "ok", "recognition_ready": app.state.detector is not None}


async def bounded_stream(request):
    size = 0
    async for chunk in request.stream():
        size += len(chunk)
        if size > MAX_BODY:
            raise HTTPException(413)
        yield chunk


async def read_form(request: Request, field="request_id"):
    if (
        request.headers.get("content-type", "").split(";")[0].strip().lower()
        != "multipart/form-data"
    ):
        raise HTTPException(415)
    try:
        length = int(request.headers.get("content-length", 0))
        if length > MAX_BODY:
            raise HTTPException(413)
        parser = MemoryForm(
            request.headers,
            bounded_stream(request),
            max_files=1,
            max_fields=1,
            max_part_size=256 if field == "request_id" else 15 * 1024,
        )
        form = await parser.parse()
        try:
            value, upload = form.get(field), form.get("image")
            if not isinstance(value, str):
                raise HTTPException(422)
            if field == "request_id" and not re.fullmatch(r"[a-zA-Z0-9_-]{1,64}", value):
                raise HTTPException(422)
            if not isinstance(upload, UploadFile) or upload.content_type != "image/jpeg":
                raise HTTPException(415)
            data = await upload.read(MAX_BYTES + 1)
            if len(data) > MAX_BYTES:
                raise HTTPException(413)
            return value, data
        finally:
            await form.close()
    except (ValueError, MultiPartException, MultipartParseError, ClientDisconnect, KeyError):
        raise HTTPException(422) from None


def decode(data):
    if not data.startswith(b"\xff\xd8\xff"):
        raise HTTPException(415)
    try:
        with Image.open(BytesIO(data), formats=["JPEG"]) as image:
            if image.width * image.height > MAX_PIXELS:
                raise HTTPException(413)
            if min(image.size) < 8:
                raise HTTPException(422)
            pixels = image.convert("RGB")
    except Image.DecompressionBombError:
        raise HTTPException(413) from None
    except (UnidentifiedImageError, ValueError, OSError, SyntaxError):
        raise HTTPException(422) from None
    return pixels


def predict(data, detector):
    with decode(data) as pixels:
        return detector(pixels)


def limit(attempts):
    now = monotonic()
    while attempts and now - attempts[0] >= 60:
        attempts.popleft()
    if len(attempts) >= PER_MINUTE:
        raise HTTPException(429, headers={"Retry-After": "60"})
    attempts.append(now)


@app.post("/api/recognize")
async def recognize(request: Request):
    state = app.state
    detector = state.detector
    if detector is None:
        raise HTTPException(503)
    # One CPU model and a bounded global budget for this single-table installation.
    limit(state.attempts)
    try:
        async with asyncio.timeout(TIMEOUT):
            ident, data = await read_form(request)
            if state.worker and not state.worker.done():
                raise HTTPException(429, headers={"Retry-After": "1"})
            worker = asyncio.create_task(asyncio.to_thread(predict, data, detector))
            state.worker = worker

            def release(done):
                if not done.cancelled():
                    done.exception()
                if state.worker is done:
                    state.worker = None

            worker.add_done_callback(release)
            # Keep the slot occupied even if a timeout or disconnect occurs.
            tiles = await asyncio.shield(worker)
            return JSONResponse(
                {"request_id": ident, "model_version": detector.version, "tiles": tiles}
            )
    except HTTPException:
        raise
    except Exception:  # noqa: BLE001 - never log private decoder and inference inputs
        raise HTTPException(503, "Recognition unavailable") from None


def save_feedback(path, annotation, data):
    try:
        sample = Sample.model_validate_json(annotation)
    except ValueError:
        raise HTTPException(422) from None
    with decode(data) as pixels:
        if pixels.width > 2400 or pixels.height > 1600:
            raise HTTPException(413)
        return save(path, sample, pixels)


@app.post("/api/feedback")
async def feedback(request: Request):
    # Require a non-simple request. The recognition route never writes to the sample store.
    if request.headers.get("x-agarisnap-feedback") != "1":
        raise HTTPException(403)
    path = os.getenv("AGARISNAP_FEEDBACK_DB")
    if not path:
        raise HTTPException(503)
    state = app.state
    limit(state.feedback_attempts)
    try:
        async with asyncio.timeout(TIMEOUT):
            annotation, data = await read_form(request, "sample")
        if state.feedback_lock.locked():
            raise HTTPException(429)
        async with state.feedback_lock:
            saved = await asyncio.to_thread(save_feedback, Path(path), annotation, data)
        return {"status": "saved" if saved else "duplicate"}
    except HTTPException:
        raise
    except sqlite3.Error as error:
        if getattr(error, "sqlite_errorcode", None) == sqlite3.SQLITE_FULL:
            raise HTTPException(507) from None
        raise HTTPException(503) from None
    except (TimeoutError, ValueError, OSError):
        raise HTTPException(503, "Feedback unavailable") from None
