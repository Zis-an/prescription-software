/**
 * The Bangla voice assistant's models on this computer (apps/voice-service).
 * Started the first time a signed-in panel asks; stops with the app. Without an install here,
 * the panel uses the server's.
 */
import { spawn, type ChildProcess } from "node:child_process";
import { randomBytes } from "node:crypto";
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { app } from "electron";
import { resolveBundledOllama } from "./runtime-paths";

type Health = { ok: boolean; service?: string; asr?: boolean; tts?: boolean; llm?: boolean; errors?: Record<string, string> };

const PATHS = new Set(["/transcribe", "/understand", "/reply", "/speak", "/warm"]);
let child: ChildProcess | null = null;
let base = "";
let token = "";
let starting: Promise<Health> | null = null;

function codeDir(): string {
  return app.isPackaged ? path.join(process.resourcesPath, "voice-service") : path.resolve(__dirname, "..", "..", "..", "voice-service");
}

/** Where `.venv` and `models` are: beside the code in development, else where install.ps1 put them. */
function homeDir(): string | null {
  const homes = [process.env.CLINICAL_OS_VOICE_HOME, app.isPackaged ? "" : codeDir(), path.join(process.env.LOCALAPPDATA || os.homedir(), "ClinicalOS", "voice")];
  return homes.find((h): h is string => !!h && fs.existsSync(pythonIn(h)) && fs.existsSync(path.join(h, "models", "zipformer", "int8", "encoder.onnx"))) ?? null;
}
const pythonIn = (home: string) => (process.platform === "win32" ? path.join(home, ".venv", "Scripts", "python.exe") : path.join(home, ".venv", "bin", "python"));

async function ask<T>(url: string, route: string, body?: unknown, timeout = 90_000): Promise<T> {
  const res = await fetch(url + route, {
    method: body === undefined ? "GET" : "POST",
    headers: { "Content-Type": "application/json", ...(token ? { "X-Voice-Token": token } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(timeout),
  });
  if (!res.ok) throw new Error(`voice service answered ${res.status}`);
  return (await res.json()) as T;
}
const health = (url: string) => ask<Health>(url, "/health", undefined, 1500).then((h) => (h.service === "clinical-os-voice" ? h : null), () => null);

const freePort = () =>
  new Promise<number>((resolve, reject) => {
    const s = net.createServer();
    s.on("error", reject);
    s.listen(0, "127.0.0.1", () => {
      const { port } = s.address() as net.AddressInfo;
      s.close(() => resolve(port));
    });
  });

async function boot(): Promise<Health> {
  if (process.env.CLINICAL_OS_VOICE_LOCAL === "0") return { ok: false };
  if (base) {
    const h = await health(base);
    if (h) return h;
    stopVoiceLocal();
  }
  // One already running on this computer (scripts/start-voice-service.ps1) is shared.
  token = "";
  const shared = await health("http://127.0.0.1:8790");
  if (shared?.asr) {
    base = "http://127.0.0.1:8790";
    return shared;
  }
  const home = homeDir();
  const code = codeDir();
  if (!home || !fs.existsSync(path.join(code, "server.py"))) return { ok: false };

  const port = await freePort();
  const url = `http://127.0.0.1:${port}`;
  token = randomBytes(24).toString("hex");
  const ollama = process.env.VOICE_OLLAMA_EXE || process.env.CLINICAL_OS_OLLAMA || resolveBundledOllama();
  const proc = spawn(pythonIn(home), [path.join(code, "server.py")], {
    cwd: code,
    windowsHide: true,
    stdio: ["ignore", "ignore", "ignore"],
    env: {
      ...process.env,
      VOICE_HOST: "127.0.0.1",
      VOICE_PORT: String(port),
      VOICE_SERVICE_TOKEN: token,
      VOICE_ALLOWED_ORIGINS: "",
      VOICE_MODELS_DIR: path.join(home, "models"),
      VOICE_PARENT_PID: String(process.pid),
      PYTHONIOENCODING: "utf-8",
      PYTHONDONTWRITEBYTECODE: "1",
      ...(ollama ? { VOICE_OLLAMA_EXE: ollama } : {}),
    },
  });
  child = proc;
  const gone = () => {
    if (child === proc) {
      child = null;
      base = "";
    }
  };
  proc.on("exit", gone);
  proc.on("error", gone);
  for (let i = 0; i < 80 && child === proc; i++) {
    await new Promise((r) => setTimeout(r, 500));
    const h = await health(url);
    if (h?.asr && (h.tts || h.errors?.tts)) {
      base = url;
      return h;
    }
    if (h?.errors?.asr) break;
  }
  stopVoiceLocal();
  return { ok: false };
}

export function startVoiceLocal(): Promise<Health> {
  starting ??= boot()
    .catch(() => ({ ok: false }))
    .finally(() => {
      starting = null;
    });
  return starting;
}

export async function callVoiceLocal(route: string, body: unknown): Promise<unknown> {
  if (!PATHS.has(route) || !body || typeof body !== "object") throw new Error("Unknown voice request");
  if (!base && !(await startVoiceLocal()).ok) throw new Error("voice service is not running");
  return ask(base, route, body);
}

export function stopVoiceLocal(): void {
  const proc = child;
  child = null;
  base = "";
  if (!proc?.pid) return;
  // The whole tree: the service may have started its own Ollama.
  if (process.platform === "win32") spawn(path.join(process.env.SystemRoot || "C:\\Windows", "System32", "taskkill.exe"), ["/T", "/F", "/PID", String(proc.pid)], { windowsHide: true, stdio: "ignore", detached: true }).unref();
  else proc.kill("SIGTERM");
}
