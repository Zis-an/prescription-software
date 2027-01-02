/**
 * Local LLM assistant layer via Ollama + gemma4:e4b.
 * First desktop run: ensure Ollama is installed, serve is up, model is ready.
 * Reuses a Gemma already on this PC (including the voice-assistant store) so it is not downloaded twice.
 * The retired Qwen model is removed when it is still installed, so only Gemma remains.
 * Not used by the browser web app — desktop only.
 */
import { type ChildProcess, execFileSync, spawn } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import https from "node:https";
import os from "node:os";
import path from "node:path";
import { pipeline } from "node:stream";
import { app } from "electron";
import { resolveBundledOllama, resolveOllamaModelsDir } from "./runtime-paths";

const DEFAULT_MODEL = "gemma4:e4b";
const DEFAULT_HOST = "http://127.0.0.1:11434";
const PORTABLE_ZIP_URL =
  "https://github.com/ollama/ollama/releases/download/v0.40.22/ollama-windows-amd64.zip";

export type LocalLlmStatus = {
  enabled: boolean;
  phase:
    | "idle"
    | "checking"
    | "installing-ollama"
    | "starting"
    | "pulling-model"
    | "ready"
    | "error";
  model: string;
  ready: boolean;
  message: string;
  error?: string;
};

let status: LocalLlmStatus = {
  enabled: true,
  phase: "idle",
  model: process.env.CLINICAL_OS_LLM_MODEL || DEFAULT_MODEL,
  ready: false,
  message: "Local LLM not started",
};

let ensuring: Promise<boolean> | null = null;
let serveProc: ChildProcess | null = null;
let ollamaHost = DEFAULT_HOST;
let serveModelsDir = "";

function llmDisabled(): boolean {
  return String(process.env.CLINICAL_OS_LLM_DISABLE || "").trim() === "1";
}

function modelName(): string {
  return String(process.env.CLINICAL_OS_LLM_MODEL || DEFAULT_MODEL).trim() || DEFAULT_MODEL;
}

export function localLlmModel(): string {
  return modelName();
}

export function localLlmHost(): string {
  return ollamaHost;
}

function manifestRel(model: string): string {
  const [name, tag = "latest"] = model.split(":");
  return path.join("manifests", "registry.ollama.ai", "library", name, tag);
}

function storeHasModel(store: string, model: string): boolean {
  return Boolean(store) && fs.existsSync(path.join(store, manifestRel(model)));
}

function candidateStores(): string[] {
  const home = process.env.USERPROFILE || os.homedir();
  const local = process.env.LOCALAPPDATA || "";
  const voiceHome = process.env.CLINICAL_OS_VOICE_HOME || "";
  const dirs = [
    process.env.CLINICAL_OS_OLLAMA_MODELS || "",
    process.env.OLLAMA_MODELS || "",
    resolveOllamaModelsDir(),
    home ? path.join(home, ".ollama", "models") : "",
    voiceHome ? path.join(voiceHome, "models", "ollama") : "",
    local ? path.join(local, "ClinicalOS", "voice", "models", "ollama") : "",
    path.resolve(__dirname, "..", "..", "..", "voice-service", "models", "ollama"),
  ];
  return [...new Set(dirs.filter((dir) => dir && fs.existsSync(dir)))];
}

function findLocalStore(model: string): string | null {
  return candidateStores().find((dir) => storeHasModel(dir, model)) || null;
}

function linkOrCopy(src: string, dest: string): void {
  if (fs.existsSync(dest)) return;
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  try {
    fs.linkSync(src, dest);
  } catch {
    fs.copyFileSync(src, dest);
  }
}

/** Copy or hard-link one Ollama model from a store that already has it. No network pull. */
function importModel(from: string, to: string, model: string): boolean {
  if (!from || !to) return false;
  if (path.resolve(from) === path.resolve(to)) return storeHasModel(to, model);
  const srcManifest = path.join(from, manifestRel(model));
  if (!fs.existsSync(srcManifest)) return false;
  try {
    const parsed = JSON.parse(fs.readFileSync(srcManifest, "utf8")) as {
      config?: { digest?: string };
      layers?: Array<{ digest?: string }>;
    };
    const digests = [parsed.config?.digest, ...(parsed.layers || []).map((layer) => layer.digest)].filter(
      (digest): digest is string => Boolean(digest)
    );
    for (const digest of digests) {
      const blob = digest.replace(":", "-");
      const srcBlob = path.join(from, "blobs", blob);
      if (fs.existsSync(srcBlob)) linkOrCopy(srcBlob, path.join(to, "blobs", blob));
    }
    linkOrCopy(srcManifest, path.join(to, manifestRel(model)));
    return storeHasModel(to, model);
  } catch (ex) {
    console.warn("[llm] could not reuse local model files", ex);
    return false;
  }
}

function runningStore(): string {
  if (serveModelsDir) return serveModelsDir;
  const home = process.env.USERPROFILE || os.homedir();
  return process.env.OLLAMA_MODELS || path.join(home, ".ollama", "models");
}

function vendorDir(): string {
  const dir = path.join(app.getPath("userData"), "clinical-os", "ollama");
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function markerPath(name: string): string {
  return path.join(vendorDir(), name);
}

function setStatus(partial: Partial<LocalLlmStatus>): void {
  status = { ...status, ...partial, model: modelName() };
}

export function getLocalLlmStatus(): LocalLlmStatus {
  return { ...status, model: modelName(), enabled: !llmDisabled() };
}

function findOllamaExe(): string | null {
  const fromEnv = process.env.CLINICAL_OS_OLLAMA;
  if (fromEnv && fs.existsSync(fromEnv)) return fromEnv;

  const bundled = resolveBundledOllama();
  if (bundled) return bundled;

  // App-managed portable copy under userData (downloaded once if package omitted models).
  const portable = path.join(vendorDir(), "portable", "ollama.exe");
  if (fs.existsSync(portable)) return portable;

  return null;
}

function httpJson<T>(
  method: string,
  urlStr: string,
  body?: unknown,
  timeoutMs = 30_000
): Promise<{ ok: boolean; status: number; data: T | null; error?: string }> {
  const u = new URL(urlStr);
  const payload = body == null ? null : Buffer.from(JSON.stringify(body), "utf8");
  const lib = u.protocol === "https:" ? https : http;

  return new Promise((resolve) => {
    const req = lib.request(
      {
        protocol: u.protocol,
        hostname: u.hostname,
        port: u.port,
        path: u.pathname + u.search,
        method,
        headers: {
          "Content-Type": "application/json",
          ...(payload ? { "Content-Length": String(payload.length) } : {}),
        },
        timeout: timeoutMs,
      },
      (res) => {
        const chunks: Buffer[] = [];
        res.on("error", (err) => resolve({ ok: false, status: 0, data: null, error: err.message || "Ollama unreachable" }));
        res.on("data", (c) => chunks.push(Buffer.isBuffer(c) ? c : Buffer.from(c)));
        res.on("end", () => {
          const raw = Buffer.concat(chunks).toString("utf8");
          let data: T | null = null;
          try {
            data = raw ? (JSON.parse(raw) as T) : null;
          } catch {
            data = null;
          }
          resolve({
            ok: (res.statusCode || 500) < 400,
            status: res.statusCode || 0,
            data,
          });
        });
      }
    );
    req.on("timeout", () => {
      req.destroy();
      resolve({ ok: false, status: 0, data: null, error: "Ollama timed out" });
    });
    req.on("error", (err) => {
      resolve({ ok: false, status: 0, data: null, error: err.message });
    });
    if (payload) req.write(payload);
    req.end();
  });
}

async function ollamaTags(host = ollamaHost): Promise<string[]> {
  const res = await httpJson<{ models?: Array<{ name?: string }> }>(
    "GET",
    `${host}/api/tags`,
    undefined,
    3_000
  );
  if (!res.ok || !res.data?.models) return [];
  return res.data.models.map((m) => String(m.name || "")).filter(Boolean);
}

function modelPresent(tags: string[], want: string): boolean {
  const w = want.toLowerCase();
  const wBase = w.split(":")[0];
  return tags.some((t) => {
    const n = t.toLowerCase();
    if (n === w || n.startsWith(`${w}`)) return true;
    const nBase = n.split(":")[0];
    return nBase === wBase && n.includes(":") && w.includes(":");
  });
}

function downloadFile(url: string, dest: string): Promise<void> {
  return new Promise((resolve, reject) => {
    https
      .get(url, (res) => {
        if (res.statusCode && res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
          res.resume();
          downloadFile(new URL(res.headers.location, url).href, dest).then(resolve, reject);
          return;
        }
        if ((res.statusCode || 500) >= 400) {
          res.resume();
          reject(new Error(`Download failed HTTP ${res.statusCode}`));
          return;
        }
        // Named only when complete: a cut-off download must not be reused.
        const part = `${dest}.part`;
        pipeline(res, fs.createWriteStream(part), (err) => {
          if (err) {
            fs.unlink(part, () => reject(err));
            return;
          }
          fs.rename(part, dest, (e) => (e ? reject(e) : resolve()));
        });
      })
      .on("error", reject);
  });
}

async function installOllamaIfNeeded(): Promise<string | null> {
  let exe = findOllamaExe();
  if (exe) return exe;

  setStatus({
    phase: "installing-ollama",
    ready: false,
    message: "Downloading portable Ollama into app data…",
  });
  const zipPath = path.join(vendorDir(), "ollama-windows-amd64.zip");
  const extractDir = path.join(vendorDir(), "portable");
  try {
    if (!fs.existsSync(zipPath) || fs.statSync(zipPath).size < 50_000_000) {
      await downloadFile(PORTABLE_ZIP_URL, zipPath);
    }
    fs.mkdirSync(extractDir, { recursive: true });
    // Prefer PowerShell Expand-Archive (no extra deps).
    await new Promise<void>((resolve, reject) => {
      const ps = spawn(
        "powershell.exe",
        [
          "-NoProfile",
          "-Command",
          `Expand-Archive -LiteralPath '${zipPath.replace(/'/g, "''")}' -DestinationPath '${extractDir.replace(/'/g, "''")}' -Force`,
        ],
        { windowsHide: true, stdio: "ignore" }
      );
      ps.on("exit", (code) => (code === 0 ? resolve() : reject(new Error(`expand exit ${code}`))));
      ps.on("error", reject);
    }).catch((ex) => {
      // A damaged archive would fail again on every start.
      fs.rmSync(zipPath, { force: true });
      throw ex;
    });
    // Flatten one nested folder if present.
    if (!fs.existsSync(path.join(extractDir, "ollama.exe"))) {
      const nested = fs.readdirSync(extractDir, { withFileTypes: true }).find((d) => d.isDirectory());
      if (nested) {
        const nestPath = path.join(extractDir, nested.name);
        for (const name of fs.readdirSync(nestPath)) {
          fs.renameSync(path.join(nestPath, name), path.join(extractDir, name));
        }
      }
    }
    exe = findOllamaExe();
    if (exe) return exe;
  } catch (ex) {
    const msg = ex instanceof Error ? ex.message : String(ex);
    setStatus({
      phase: "error",
      ready: false,
      message: "Portable Ollama setup failed — rebuild with scripts/prepare-desktop-runtime.ps1",
      error: msg,
    });
    return null;
  }
  setStatus({
    phase: "error",
    ready: false,
    message: "ollama.exe missing after portable extract",
  });
  return null;
}

async function ensureServe(exe: string): Promise<boolean> {
  const tags = await ollamaTags(DEFAULT_HOST);
  if (tags.length || (await httpJson("GET", `${DEFAULT_HOST}/api/tags`, undefined, 2_000)).ok) {
    ollamaHost = DEFAULT_HOST;
    return true;
  }
  setStatus({ phase: "starting", ready: false, message: "Starting bundled Ollama…" });
  const modelsDir = findLocalStore(modelName()) || resolveOllamaModelsDir();
  serveModelsDir = modelsDir;
  try {
    serveProc = spawn(exe, ["serve"], {
      windowsHide: true,
      stdio: "ignore",
      detached: true,
      env: {
        ...process.env,
        OLLAMA_MODELS: modelsDir,
        OLLAMA_HOST: "127.0.0.1:11434",
        OLLAMA_MAX_LOADED_MODELS: "1",
      },
      cwd: path.dirname(exe),
    });
    serveProc.on("error", (err) => console.warn("[llm] ollama serve spawn failed", err));
    serveProc.unref();
  } catch (ex) {
    console.warn("[llm] ollama serve spawn failed", ex);
  }
  for (let i = 0; i < 40; i++) {
    await new Promise((r) => setTimeout(r, 500));
    if ((await httpJson("GET", `${DEFAULT_HOST}/api/tags`, undefined, 2_000)).ok) {
      ollamaHost = DEFAULT_HOST;
      return true;
    }
  }
  return false;
}

const RETIRED_MODELS = ["qwen3:4b-instruct"];

/** Drop the old Clinical OS model so Ollama keeps only Gemma. */
function dropRetiredModels(exe: string): void {
  let tags: string[] = [];
  try {
    tags = execFileSync(exe, ["list"], { encoding: "utf8", windowsHide: true, timeout: 15_000 })
      .split(/\r?\n/)
      .map((line) => line.trim().split(/\s+/)[0] || "")
      .filter(Boolean);
  } catch {
    return;
  }
  for (const name of RETIRED_MODELS) {
    if (!tags.some((t) => t.toLowerCase() === name)) continue;
    try {
      execFileSync(exe, ["rm", name], { windowsHide: true, timeout: 60_000, stdio: "ignore" });
      console.info(`[llm] removed retired model=${name}`);
    } catch (ex) {
      console.warn(`[llm] could not remove retired model ${name}`, ex);
    }
  }
}

async function ensureModel(exe: string): Promise<boolean> {
  const want = modelName();
  let tags = await ollamaTags();
  if (modelPresent(tags, want)) {
    fs.writeFileSync(
      markerPath("model-ready.json"),
      JSON.stringify({ model: want, at: new Date().toISOString() }),
      "utf8"
    );
    return true;
  }
  const local = findLocalStore(want);
  if (local) {
    setStatus({
      phase: "starting",
      ready: false,
      message: `Using ${want} already on this PC…`,
    });
    const dest = runningStore();
    if (importModel(local, dest, want)) {
      for (let i = 0; i < 20; i++) {
        tags = await ollamaTags();
        if (modelPresent(tags, want)) {
          fs.writeFileSync(
            markerPath("model-ready.json"),
            JSON.stringify({ model: want, at: new Date().toISOString(), reused: local }),
            "utf8"
          );
          return true;
        }
        await new Promise((r) => setTimeout(r, 250));
      }
    }
  }
  if (local) {
    setStatus({
      phase: "error",
      ready: false,
      message: `${want} is already on this PC, but Ollama on ${ollamaHost} could not see it`,
    });
    return false;
  }
  setStatus({
    phase: "pulling-model",
    ready: false,
    message: `Downloading ${want} (one-time, ~6.5 GB)…`,
  });
  try {
    const modelsDir = serveModelsDir || resolveOllamaModelsDir();
    await new Promise<void>((resolve, reject) => {
      const proc = spawn(exe, ["pull", want], {
        windowsHide: true,
        stdio: "ignore",
        env: {
          ...process.env,
          OLLAMA_MODELS: modelsDir,
          OLLAMA_HOST: "127.0.0.1:11434",
        },
        cwd: path.dirname(exe),
      });
      const timer = setTimeout(() => {
        try {
          proc.kill();
        } catch {
          /* ignore */
        }
        reject(new Error("ollama pull timed out"));
      }, 45 * 60_000);
      proc.on("exit", (code) => {
        clearTimeout(timer);
        if (code === 0) resolve();
        else reject(new Error(`ollama pull exit ${code}`));
      });
      proc.on("error", (err) => {
        clearTimeout(timer);
        reject(err);
      });
    });
  } catch (ex) {
    const msg = ex instanceof Error ? ex.message : String(ex);
    setStatus({
      phase: "error",
      ready: false,
      message: "Model download failed",
      error: msg,
    });
    return false;
  }
  tags = await ollamaTags();
  if (!modelPresent(tags, want)) {
    setStatus({
      phase: "error",
      ready: false,
      message: "Model pull finished but model not listed",
    });
    return false;
  }
  fs.writeFileSync(
    markerPath("model-ready.json"),
    JSON.stringify({ model: want, at: new Date().toISOString() }),
    "utf8"
  );
  return true;
}

/** Install Ollama + pull model once. Safe to call on app boot. */
export async function ensureLocalLlm(): Promise<boolean> {
  if (llmDisabled()) {
    setStatus({
      enabled: false,
      phase: "idle",
      ready: false,
      message: "Local LLM disabled",
    });
    return false;
  }
  if (ensuring) return ensuring;
  ensuring = (async () => {
    setStatus({ phase: "checking", ready: false, message: "Checking local LLM…" });
    const exe = await installOllamaIfNeeded();
    if (!exe) return false;
    if (!(await ensureServe(exe))) {
      setStatus({
        phase: "error",
        ready: false,
        message: "Could not reach Ollama on 127.0.0.1:11434",
      });
      return false;
    }
    if (!(await ensureModel(exe))) return false;
    dropRetiredModels(exe);
    setStatus({
      phase: "ready",
      ready: true,
      message: `Local LLM ready (${modelName()})`,
      error: undefined,
    });
    console.info(`[llm] ready model=${modelName()}`);
    return true;
  })()
    .catch((ex) => {
      console.warn("[llm] setup failed", ex);
      setStatus({ phase: "error", ready: false, message: "Local LLM setup failed", error: String(ex) });
      return false;
    })
    .finally(() => {
      ensuring = null;
    });
  return ensuring;
}

export async function localLlmAsk(opts: {
  system?: string;
  user: string;
  temperature?: number;
  numPredict?: number;
}): Promise<{ ok: boolean; text: string; error?: string; engine: string }> {
  if (llmDisabled()) {
    return { ok: false, text: "", error: "Local LLM disabled", engine: "ollama" };
  }
  if (!status.ready) {
    const ok = await ensureLocalLlm();
    if (!ok) {
      return {
        ok: false,
        text: "",
        error: status.error || status.message || "Local LLM not ready",
        engine: "ollama",
      };
    }
  }

  const system =
    opts.system ||
    "You are Clinical OS desktop support. Explain product issues in short plain English. Never invent drug doses or medical diagnosis. Prefer cause → what to try next.";

  const res = await httpJson<{
    message?: { content?: string };
    error?: string;
  }>(
    "POST",
    `${ollamaHost}/api/chat`,
    {
      model: modelName(),
      stream: false,
      think: false,
      messages: [
        { role: "system", content: system },
        { role: "user", content: String(opts.user || "").slice(0, 6000) },
      ],
      options: {
        temperature: opts.temperature ?? 0.2,
        num_predict: opts.numPredict ?? 220,
      },
    },
    180_000
  );

  if (!res.ok || !res.data) {
    return {
      ok: false,
      text: "",
      error: res.error || "Ollama chat failed",
      engine: "ollama",
    };
  }
  const text = String(res.data.message?.content || "")
    .replace(/<think>[\s\S]*?<\/think>/g, "")
    .trim();
  if (!text) {
    return { ok: false, text: "", error: "Empty LLM response", engine: "ollama" };
  }
  return { ok: true, text, engine: `ollama:${modelName()}` };
}
