"""Clinical OS Bangla voice service: hears (Bangla Zipformer), understands (Gemma 4 E4B), speaks (Indic Tiny TTS).

It keeps no audio and no transcripts. Audio travels as base64 WAV inside JSON.

Env:
  VOICE_HOST=127.0.0.1  VOICE_PORT=8790
  VOICE_MODELS_DIR      folder made by setup_models.py (default ./models)
  VOICE_SERVICE_TOKEN   shared secret, sent as X-Voice-Token. Required when VOICE_HOST is not loopback.
  VOICE_ALLOWED_ORIGINS comma list of web app origins that may call this PC's service directly (helper mode)
  VOICE_THREADS=4  VOICE_LLM_MODEL=gemma4:e4b  VOICE_OLLAMA_URL  VOICE_WARM_LLM=1  VOICE_PARENT_PID
"""
import base64
import binascii
import hmac
import io
import json
import os
import re
import signal
import sys
import threading
import time
import wave
from collections import OrderedDict
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
import understand as U  # noqa: E402

HERE = Path(__file__).resolve().parent
MODELS = Path(os.environ.get("VOICE_MODELS_DIR") or HERE / "models")
HOST = os.environ.get("VOICE_HOST", "127.0.0.1")
PORT = int(os.environ.get("VOICE_PORT", "8790"))
TOKEN = os.environ.get("VOICE_SERVICE_TOKEN", "").strip()
ORIGINS = {o.strip().rstrip("/") for o in os.environ.get("VOICE_ALLOWED_ORIGINS", "").split(",") if o.strip() and o.strip() != "*"}
THREADS = int(os.environ.get("VOICE_THREADS", "4"))
VOICE = "male"  # lowest error of the voices tested
MAX_BODY = 4 * 1024 * 1024
MAX_SECONDS = 20
LOOPBACK = {"127.0.0.1", "localhost", "::1"}


class Bad(Exception):
    def __init__(self, status, msg):
        super().__init__(msg)
        self.status = status


class Gate:
    """One at a time per model, with a short waiting line."""

    def __init__(self, waiting=8):
        self.lock, self.slots = threading.Lock(), threading.BoundedSemaphore(waiting + 1)

    def __enter__(self):
        if not self.slots.acquire(blocking=False):
            raise Bad(429, "busy")
        self.lock.acquire()

    def __exit__(self, *a):
        self.lock.release()
        self.slots.release()


def read_wav(b64):
    try:
        raw = base64.b64decode(b64 or "", validate=True)
        with wave.open(io.BytesIO(raw)) as w:
            if w.getsampwidth() != 2 or w.getnchannels() not in (1, 2) or not 8000 <= w.getframerate() <= 48000:
                raise Bad(400, "need 16-bit PCM WAV")
            sr, ch = w.getframerate(), w.getnchannels()
            pcm = np.frombuffer(w.readframes(min(w.getnframes(), sr * MAX_SECONDS)), dtype="<i2")
    except (binascii.Error, wave.Error, EOFError, ValueError, TypeError):
        raise Bad(400, "bad audio")
    a = pcm.astype(np.float32) / 32768.0
    if ch == 2:
        a = a[: len(a) // 2 * 2].reshape(-1, 2).mean(axis=1)
    return a, sr


def write_wav(a, sr):
    buf = io.BytesIO()
    with wave.open(buf, "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(sr)
        w.writeframes((np.clip(a, -1, 1) * 32767).astype("<i2").tobytes())
    return base64.b64encode(buf.getvalue()).decode()


class Engine:
    def __init__(self):
        self.asr = self.tts = None
        self.errors = {}
        self.llm_ready = False
        self.llm = U.Ollama(MODELS)
        self.asr_gate, self.tts_gate, self.llm_gate = Gate(), Gate(), Gate(4)
        self.cache = OrderedDict()
        self.warming = threading.Lock()

    def load(self):
        try:
            import sherpa_onnx
            d = MODELS / "zipformer"
            self.asr = sherpa_onnx.OfflineRecognizer.from_transducer(
                encoder=str(d / "int8/encoder.onnx"), decoder=str(d / "int8/decoder.onnx"), joiner=str(d / "int8/joiner.onnx"),
                tokens=str(d / "tokens.txt"), num_threads=THREADS, sample_rate=16000, feature_dim=80,
                decoding_method="modified_beam_search", max_active_paths=4)
        except Exception as e:
            self.errors["asr"] = str(e)[:200]
        try:
            sys.path.insert(0, str(MODELS / "tiny"))
            from indic_tiny_tts import TinyTTSOnnx
            self.tts = TinyTTSOnnx.from_pretrained(str(MODELS / "tiny"), threads=THREADS)
            self.speak("জি, বলুন।")
        except Exception as e:
            self.tts = None
            self.errors["tts"] = str(e)[:200]
        for k, v in self.errors.items():
            print(f"[voice] {k} failed: {v}", flush=True)
        if os.environ.get("VOICE_WARM_LLM", "1") != "0":
            self.warm("doctor")

    def warm(self, role):
        if not self.warming.acquire(blocking=False):
            return
        try:
            U.warm(self.llm, role)
            self.llm_ready = True
            self.errors.pop("llm", None)
        except Exception as e:
            self.llm_ready = False
            self.errors["llm"] = str(e)[:200]
            print(f"[voice] llm failed: {e}", flush=True)
        finally:
            self.warming.release()

    def health(self):
        return {"ok": True, "service": "clinical-os-voice", "asr": self.asr is not None, "tts": self.tts is not None,
                "llm": self.llm_ready, "warming": self.warming.locked(), "model": U.MODEL, "voice": VOICE, "errors": self.errors}

    def hear(self, b64):
        if self.asr is None:
            raise Bad(503, "speech recognition is not ready")
        a, sr = read_wav(b64)
        if len(a) < sr * 0.2:
            return ""
        with self.asr_gate:
            s = self.asr.create_stream()
            s.accept_waveform(sr, a)
            self.asr.decode_stream(s)
            return s.result.text.strip()

    def speak(self, text):
        if self.tts is None:
            raise Bad(503, "voice is not ready")
        text = re.sub(r"\s+", " ", text).strip()[:600]
        if not text:
            raise Bad(400, "no text")
        with self.tts_gate:
            if text in self.cache:
                self.cache.move_to_end(text)
                return self.cache[text]
            try:
                wav = write_wav(np.asarray(self.tts.synthesize(text, voice=VOICE, seed=0), dtype=np.float32), self.tts.sample_rate)
            except Exception:
                raise Bad(422, "cannot speak this text")
            if len(text) <= 80:
                self.cache[text] = wav
                if len(self.cache) > 100:
                    self.cache.popitem(last=False)
            return wav

    def think(self, fn):
        with self.llm_gate:
            try:
                if not self.llm_ready and not self.llm.ensure():
                    raise U.ModelUnavailable("model unavailable")
                out = fn()
                self.llm_ready = True
                self.errors.pop("llm", None)
                return out
            except U.ModelUnavailable as e:
                self.llm_ready = False
                raise Bad(503, str(e))


ENGINE = None


def text_of(b, key="text", limit=500):
    v = b.get(key)
    if not isinstance(v, str):
        return ""
    return v.strip()[:limit]


def list_of(b, key):
    v = b.get(key)
    return v if isinstance(v, list) else []


def handle(path, b):
    e = ENGINE
    if path == "/transcribe":
        heard = e.hear(b.get("audio"))
        woke, rest = U.split_wake(heard)
        if b.get("wake") and not woke:
            return {"woke": False, "text": ""}  # not meant for the assistant: dropped here
        return {"woke": woke, "text": rest}
    if path == "/understand":
        role, text = text_of(b, "role"), text_of(b)
        if role not in U.ROLES or not text:
            raise Bad(400, "role and text are required")
        fields = [f for f in list_of(b, "fields") if isinstance(f, str)] if "fields" in b else None
        hints = [{"phrase": text_of(h, "phrase", 200), "code": text_of(h, "code", 40)} for h in list_of(b, "hints")[:3] if isinstance(h, dict)]
        return e.think(lambda: U.understand(e.llm, role, text, text_of(b, "code", 40) or None, fields, hints, text_of(b, "today", 10),
                                          {f for f in list_of(b, "skip") if isinstance(f, str)}))
    if path == "/reply":
        text = text_of(b)
        if not text:
            raise Bad(400, "text is required")
        notes = [n for n in list_of(b, "notes") if isinstance(n, str)]
        return {"text": e.think(lambda: U.reply(e.llm, text, notes))}
    if path == "/speak":
        return {"audio": e.speak(text_of(b, "text", 600))}
    if path == "/warm":
        threading.Thread(target=e.warm, args=(text_of(b, "role"),), daemon=True).start()
        return {"ok": True}
    raise Bad(404, "not found")


class Handler(BaseHTTPRequestHandler):
    server_version = "voice"
    timeout = 30

    def log_message(self, *a):
        pass

    def _origin(self):
        return (self.headers.get("Origin") or "").rstrip("/")

    def _send(self, status, body):
        data = json.dumps(body, ensure_ascii=False).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-store")
        o = self._origin()
        if o and o in ORIGINS:
            self.send_header("Access-Control-Allow-Origin", o)
            self.send_header("Vary", "Origin")
            self.send_header("Access-Control-Allow-Headers", "Content-Type, X-Voice-Token")
            self.send_header("Access-Control-Allow-Methods", "GET, POST")
            self.send_header("Access-Control-Allow-Private-Network", "true")
        self.end_headers()
        self.wfile.write(data)

    def _allowed(self):
        if HOST in LOOPBACK:
            host = (self.headers.get("Host") or "").rsplit(":", 1)[0].strip("[]")
            if host not in LOOPBACK:
                return False
        given = self.headers.get("X-Voice-Token") or ""
        if TOKEN and hmac.compare_digest(given.encode(), TOKEN.encode()):
            return True
        o = self._origin()
        if o:
            return o in ORIGINS
        return not TOKEN

    def do_OPTIONS(self):
        self._send(200 if self._origin() in ORIGINS else 403, {})

    def do_GET(self):
        if not self._allowed():
            return self._send(403, {"error": "forbidden"})
        if self.path == "/health":
            return self._send(200, ENGINE.health())
        self._send(404, {"error": "not found"})

    def do_POST(self):
        if not self._allowed():
            return self._send(403, {"error": "forbidden"})
        try:
            if not (self.headers.get("Content-Type") or "").startswith("application/json"):
                raise Bad(415, "json only")
            n = int(self.headers.get("Content-Length") or 0)
            if n <= 0 or n > MAX_BODY:
                raise Bad(413, "bad size")
            try:
                body = json.loads(self.rfile.read(n))
            except ValueError:
                raise Bad(400, "bad json")
            if not isinstance(body, dict):
                raise Bad(400, "bad json")
            self._send(200, handle(self.path, body))
        except Bad as e:
            self._send(e.status, {"error": str(e)})
        except (BrokenPipeError, ConnectionError):
            pass
        except Exception as e:
            print(f"[voice] {self.path} failed: {type(e).__name__}", flush=True)
            self._send(500, {"error": "failed"})


def wait_for_exit(pid):
    if os.name == "nt":
        import ctypes
        k = ctypes.windll.kernel32
        k.OpenProcess.restype = ctypes.c_void_p
        handle = k.OpenProcess(0x00100000, False, pid)  # SYNCHRONIZE
        if handle:
            k.WaitForSingleObject(ctypes.c_void_p(handle), 0xFFFFFFFF)
        return
    while os.getppid() == pid:
        time.sleep(2)


class Server(ThreadingHTTPServer):
    daemon_threads = True
    allow_reuse_address = os.name != "nt"


def main():
    global ENGINE
    if HOST not in LOOPBACK and len(TOKEN) < 16:
        sys.exit("Set VOICE_SERVICE_TOKEN (16+ characters) before listening beyond this computer.")
    ENGINE = Engine()
    srv = Server((HOST, PORT), Handler)
    threading.Thread(target=ENGINE.load, daemon=True).start()

    def bye(*_):
        ENGINE.llm.stop()
        os._exit(0)

    parent = int(os.environ.get("VOICE_PARENT_PID") or 0)
    if parent:
        # Started by the desktop app: when that goes away, so does this service.
        threading.Thread(target=lambda: (wait_for_exit(parent), bye()), daemon=True).start()
    signal.signal(signal.SIGTERM, bye)
    print(f"[voice] listening on http://{HOST}:{PORT}", flush=True)
    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        ENGINE.llm.stop()


if __name__ == "__main__":
    main()
