"""Turns a Bengali sentence into one action code and its fields, using Gemma 4 E4B on Ollama.

The model only chooses. What the action does, and whether this user may do it, is decided by the API.
"""
import datetime
import json
import os
import re
import shutil
import subprocess
import threading
import time
import unicodedata
from pathlib import Path
from urllib import error, request

HERE = Path(__file__).resolve().parent
CATALOG = json.loads((HERE / "commands.json").read_text(encoding="utf-8"))
COMMANDS = {c["code"]: c for c in CATALOG["commands"]}
ROLES = ("doctor", "assistant", "admin")

MODEL = os.environ.get("VOICE_LLM_MODEL", "gemma4:e4b")
KEEP_ALIVE = os.environ.get("VOICE_LLM_KEEP_ALIVE", "30m")

# Field -> what the model should write. Every field is text; "" means it was not said.
FIELDS = {
    "patient": "the patient's FULL name as spoken, including surname, without suffixes like কে/র/এর and without titles like সাহেব. Empty if only a pronoun (ওর, এই রোগী, ওনাকে) or no name",
    "phone": "phone number or patient ID digits only, in English digits",
    "minutes": "number of minutes as English digits",
    "age": "age in years as English digits",
    "serial": "queue serial number as English digits, only when a serial number is said",
    "amount": "money in taka as English digits",
    "bp": "blood pressure as systolic/diastolic in English digits, like 120/80",
    "pulse": "pulse rate as English digits",
    "period": "one of day, week, month, year (default day)",
    "date": "the date meant, as YYYY-MM-DD. কাল/আগামীকাল = tomorrow, পরশু = in 2 days, a weekday = its next occurrence, 'N দিন পর' = today + N",
    "time": "clock time as 24-hour HH:MM, only when a clock time is said",
    "test": "name of one specific lab test in English (e.g. Hemoglobin, Creatinine, Glucose, HbA1c). Empty for tests in general",
    "medicine": "medicine brand or generic name in English letters, as written in Bangladeshi pharmacies (e.g. Napa, Seclo, Fexo, Monas, Sergel)",
    "strength": "strength number in English digits only, like 500 or 20",
    "role": "one of doctor, assistant, or all",
    "person": "name of the staff member asked about, without suffixes. Empty if none",
    "page": "doctor page id: rx, queue, appointments, patients, reports, library, print_profiles, assistants, chambers, accounts, profile, billing, my_items, queue_setup",
    "chamber": "chamber name as spoken, without the word চেম্বার. Empty if no name was said",
    "query": "library search words, without the word লাইব্রেরি",
    "section": "prescription pad section id: cc, hx, oe, inv, dx, plan, adv, fu, physio, diet, glass, rx, or form:<id> or custom:<id>",
    "text": "the exact line to write, remove or change on the prescription, without the command words or section name. Several lines may be joined with a newline",
    "history": "history subtype: medical, surgical, drug, allergy, family, personal, investigation, other",
    "meal": "diet meal: early, breakfast, midmorning, lunch, afternoon, dinner, bedtime",
    "next": "the new wording when a pad line is being changed",
    "last": "yes when the doctor asked to take back the last line the assistant added",
}
ENUMS = {
    "role": ["doctor", "assistant", "all"],
    "section": ["cc", "hx", "oe", "inv", "dx", "plan", "adv", "fu", "physio", "diet", "glass", "rx"],
    "history": ["medical", "surgical", "drug", "allergy", "family", "personal", "investigation", "other"],
    "meal": ["early", "breakfast", "midmorning", "lunch", "afternoon", "dinner", "bedtime"],
}

REPLY_PROMPT = (
    "You are Spondon (স্পন্দন), the voice assistant of a clinic app in Bangladesh, talking to clinic staff. "
    "Answer in natural, simple Bengali in at most two short sentences, plain text only. "
    "If the user asks you to do something in the app that you cannot do, say politely that you cannot do that by voice yet. "
    "If the words seem spoken to a patient or to someone else, reply with exactly: SKIP. "
    "Never invent facts about a patient, the clinic or its numbers. Never prescribe a medicine or a dose for a specific patient. "
    "For general health questions give brief, careful, widely accepted information."
)


class ModelUnavailable(Exception):
    pass


def norm(s):
    s = unicodedata.normalize("NFC", s or "").replace("\u200c", "").replace("\u200d", "")
    s = "".join(c if (unicodedata.category(c)[0] in "LMN") else " " for c in s)
    return " ".join(s.lower().split())


def codes_for(role):
    return [c for c, v in COMMANDS.items() if role in v["roles"]]


def system_prompt(role):
    lines = ["You route Bengali voice commands in a clinic app in Bangladesh to exactly one action code.",
             "The text may come from speech recognition and contain small errors.",
             "Reply with only the action code, nothing else.", "", "Actions:"]
    for code in codes_for(role):
        c = COMMANDS[code]
        lines.append(f'{code}: {c["desc"]}. e.g. "{c["examples"][0]}" "{c["examples"][1]}"')
    o = CATALOG["other"]
    lines.append(f'other: {o["desc"]}. e.g. "{o["examples"][0]}" "{o["examples"][2]}"')
    return "\n".join(lines)


def parse_code(txt, codes):
    found = [(m.start(), c) for c in list(codes) + ["other"] for m in [re.search(r"\b" + c + r"\b", txt)] if m]
    return min(found)[1] if found else "other"


# ---- wake word ----
WAKE = "স্পন্দন"
WAKE_VARIANTS = {"স্পন্দন", "স্পন্দোন", "স্পন্দনা", "স্পন্দন", "ইস্পন্দন", "এস্পন্দন", "স্পন্ডন", "সপন্দন", "স্পন্দান", "স্পন্দনি", "spondon", "spandan"}
GREET = {"এই", "হেই", "হ্যালো", "হেলো", "ও", "শোনো", "শুনো", "আচ্ছা", "ওহে"}


def _dist(a, b):
    prev = list(range(len(b) + 1))
    for i, x in enumerate(a, 1):
        cur = [i]
        for j, y in enumerate(b, 1):
            cur.append(min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (x != y)))
        prev = cur
    return prev[-1]


def _is_wake(w):
    if w in WAKE_VARIANTS:
        return True
    return len(w) >= 5 and w[0] in "সশইএ" and ("প" in w[:4]) and _dist(w, WAKE) <= 2


def split_wake(text):
    """(heard, rest). The name must open the sentence, alone or after a greeting."""
    words = norm(text).split()
    start = 1 if len(words) > 1 and words[0] in GREET else 0
    if len(words) <= start:
        return False, text
    if _is_wake(words[start]):
        return True, " ".join(words[start + 1:])
    if len(words) > start + 1 and _is_wake(words[start] + words[start + 1]):
        return True, " ".join(words[start + 2:])
    return False, text


# ---- Ollama ----
class Ollama:
    def __init__(self, models_dir):
        self.fixed = os.environ.get("VOICE_OLLAMA_URL", "").rstrip("/")
        self.own_dir = Path(models_dir) / "ollama"
        self.url = self.fixed or "http://127.0.0.1:11434"
        self.proc = None
        self.lock = threading.Lock()
        self.boot = threading.Lock()

    def _call(self, url, path, body=None, timeout=120):
        data = None if body is None else json.dumps(body).encode()
        req = request.Request(url + path, data, {"Content-Type": "application/json"})
        with request.urlopen(req, timeout=timeout) as r:
            return json.load(r)

    def has_model(self, url=None):
        try:
            tags = self._call(url or self.url, "/api/tags", timeout=3).get("models", [])
        except Exception:
            return False
        return any(t.get("name") == MODEL or t.get("model") == MODEL for t in tags)

    def _desktop_store(self):
        env = os.environ.get("OLLAMA_MODELS")
        if env:
            return Path(env)
        return Path.home() / ".ollama" / "models"

    def _reuse_own_model(self, dest):
        """Make the already-downloaded Gemma visible to the desktop Ollama. No second download."""
        name, tag = MODEL.split(":")
        src = self.own_dir
        dest = Path(dest)
        rel = Path("manifests") / "registry.ollama.ai" / "library" / name / tag
        manifest = src / rel
        if not manifest.is_file():
            return False
        if src.resolve() == dest.resolve():
            return True
        data = json.loads(manifest.read_text(encoding="utf-8"))
        files = [rel]
        for layer in [data.get("config") or {}, *(data.get("layers") or [])]:
            digest = str(layer.get("digest") or "").replace(":", "-")
            if digest:
                files.append(Path("blobs") / digest)
        for item in files:
            target = dest / item
            source = src / item
            if target.exists() or not source.is_file():
                continue
            target.parent.mkdir(parents=True, exist_ok=True)
            try:
                os.link(source, target)
            except OSError:
                shutil.copy2(source, target)
        return (dest / rel).is_file()

    def _share_with_desktop(self):
        desktop = "http://127.0.0.1:11434"
        try:
            self._call(desktop, "/api/tags", timeout=2)
        except Exception:
            return False
        if not self._reuse_own_model(self._desktop_store()):
            return False
        self.url = desktop
        for _ in range(20):
            if self.has_model(desktop):
                if self.proc and self.proc.poll() is None:
                    self.stop()
                    self.proc = None
                return True
            time.sleep(0.25)
        return False

    def ensure(self):
        with self.boot:
            desktop = "http://127.0.0.1:11434"
            # A pinned URL is used only while that Ollama still has the model.
            if self.fixed and self.has_model(self.fixed):
                self.url = self.fixed
                return True
            self.url = desktop
            if self.has_model():
                return True
            if not (self.own_dir / "blobs").is_dir():
                return False
            if self._share_with_desktop():
                return True
            own = "http://127.0.0.1:" + os.environ.get("VOICE_OLLAMA_PORT", "11500")
            if self.has_model(own):
                self.url = own
                return True
            exe = os.environ.get("VOICE_OLLAMA_EXE") or shutil.which("ollama")
            if not exe:
                guess = Path(os.environ.get("LOCALAPPDATA", "")) / "Programs" / "Ollama" / "ollama.exe"
                exe = str(guess) if guess.is_file() else None
            if not exe:
                return False
            if not self.proc or self.proc.poll() is not None:
                env = {**os.environ, "OLLAMA_HOST": own.replace("http://", ""), "OLLAMA_MODELS": str(self.own_dir),
                       "OLLAMA_MAX_LOADED_MODELS": "1", "OLLAMA_NUM_PARALLEL": "1", "OLLAMA_NO_CLOUD": "1"}
                self.proc = subprocess.Popen([exe, "serve"], env=env, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
                                             creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
            for _ in range(60):
                if self.has_model(own):
                    self.url = own
                    return True
                time.sleep(0.5)
            return False

    def stop(self):
        if self.proc and self.proc.poll() is None:
            if os.name == "nt":
                subprocess.run([os.path.join(os.environ.get("SystemRoot", r"C:\Windows"), "System32", "taskkill.exe"), "/T", "/F", "/PID", str(self.proc.pid)], capture_output=True,
                               creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
            else:
                self.proc.terminate()

    def chat(self, system, user, n=16, fmt=None, timeout=90):
        body = {"model": MODEL, "stream": False, "think": False, "keep_alive": KEEP_ALIVE,
                "messages": [{"role": "system", "content": system}, {"role": "user", "content": user}],
                "options": {"temperature": 0, "num_predict": n, "num_ctx": 4096, "seed": 1}}
        if fmt:
            body["format"] = fmt
        with self.lock:
            try:
                return self._call(self.url, "/api/chat", body, timeout)["message"]["content"].strip()
            except error.HTTPError as e:
                raise ModelUnavailable(f"model error {e.code}") from e
            except (OSError, KeyError, ValueError) as e:
                if isinstance(e, error.URLError) and self.ensure():
                    try:
                        return self._call(self.url, "/api/chat", body, timeout)["message"]["content"].strip()
                    except Exception as e2:
                        raise ModelUnavailable("model unavailable") from e2
                raise ModelUnavailable("model unavailable") from e


def warm(llm, role="doctor"):
    if not llm.ensure():
        raise ModelUnavailable(f"{MODEL} is not installed")
    llm.chat(system_prompt(role if role in ROLES else "doctor"), "হ্যালো", n=1, timeout=300)


def route(llm, role, text, hints=()):
    codes = codes_for(role)
    user = text
    good = [h for h in hints if h.get("code") in codes and h.get("phrase")][:3]
    if good:
        # Learned phrases go after the fixed instructions, so those stay cached.
        seen = "; ".join(f'"{h["phrase"]}" = {h["code"]}' for h in good)
        user = f"(This user's similar phrases: {seen})\n{text}"
    return parse_code(llm.chat(system_prompt(role), user), codes)


def extract(llm, fields, text, today=None):
    fields = [f for f in fields if f in FIELDS]
    if not fields:
        return {}
    props = {f: ({"type": "string", "enum": ENUMS[f]} if f in ENUMS else {"type": "string"}) for f in fields}
    schema = {"type": "object", "properties": props, "required": fields}
    sp = ("Extract fields from a Bengali clinic voice command. Output JSON only. "
          'Use "" for any field that was not said. Never guess.\n')
    if "date" in fields:
        try:
            d = datetime.date.fromisoformat(today or "")
        except ValueError:
            d = datetime.date.today()
        days = ", ".join(f"{(d + datetime.timedelta(i)):%A}={(d + datetime.timedelta(i)).isoformat()}" for i in range(1, 8))
        sp += f"Today is {d:%A} {d.isoformat()}. Next days: {days}.\n"
    sp += "\n".join(f"{f} = {FIELDS[f]}" for f in fields)
    try:
        out = json.loads(llm.chat(sp, text, n=40 + 30 * len(fields), fmt=schema))
    except ValueError:
        return {}
    return {f: str(out.get(f) or "").strip()[:120] for f in fields if str(out.get(f) or "").strip()}


def understand(llm, role, text, code=None, fields=None, hints=(), today=None, skip=()):
    if fields is not None:
        return {"code": code or "", "slots": extract(llm, fields, text, today)}
    if code not in codes_for(role):
        code = route(llm, role, text, hints)
    slots = extract(llm, [f for f in COMMANDS[code]["slots"] if f not in skip], text, today) if code in COMMANDS else {}
    return {"code": code, "slots": slots}


def reply(llm, text, notes=()):
    sp = REPLY_PROMPT
    notes = [str(n)[:200] for n in notes][:10]
    if notes:
        sp += "\nThings this user asked you to remember:\n" + "\n".join("- " + n for n in notes)
    out = llm.chat(sp, text, n=160)
    out = re.sub(r"[*#_`>]+", "", out).strip()
    return "" if "SKIP" in out else out[:500]
