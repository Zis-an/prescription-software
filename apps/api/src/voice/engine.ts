/** Talks to the voice service (apps/voice-service) and, as the caller, to this API's own routes. */

export type Slots = Record<string, string>;
export type Op = "understand" | "reply";
export type Health = { ok: boolean; service?: string; asr?: boolean; tts?: boolean; llm?: boolean; warming?: boolean };

export class EngineDown extends Error {
  constructor(readonly busy = false) {
    super(busy ? "voice service busy" : "voice service unavailable");
  }
}

/** The model must run on the user's own computer: the client runs it and sends the turn again. */
export class NeedLocal extends Error {
  constructor(readonly op: Op, readonly body: Record<string, unknown>) {
    super("need local model");
  }
}

export function engineUrl(): string | null {
  const set = (process.env.VOICE_SERVICE_URL || "").trim().replace(/\/$/, "");
  if (set === "off") return null;
  if (set) return set;
  return (process.env.NODE_ENV || "").toLowerCase() === "production" ? null : "http://127.0.0.1:8790";
}

export async function engine<T>(path: string, body?: unknown, timeoutMs = 60_000): Promise<T> {
  const base = engineUrl();
  if (!base) throw new EngineDown();
  const token = (process.env.VOICE_SERVICE_TOKEN || "").trim();
  let res: Response;
  try {
    res = await fetch(base + path, {
      method: body === undefined ? "GET" : "POST",
      headers: { "Content-Type": "application/json", ...(token ? { "X-Voice-Token": token } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch {
    throw new EngineDown();
  }
  if (!res.ok) throw new EngineDown(res.status === 429);
  return (await res.json()) as T;
}

export function cleanSlots(raw: unknown, allowed?: string[]): Slots {
  const out: Slots = {};
  if (!raw || typeof raw !== "object") return out;
  for (const [k, v] of Object.entries(raw as Record<string, unknown>).slice(0, 20)) {
    if (allowed && !allowed.includes(k)) continue;
    if ((typeof v === "string" || typeof v === "number") && String(v).trim()) out[k] = String(v).trim().slice(0, 280);
  }
  return out;
}

export type Think = (op: Op, body: Record<string, unknown>) => Promise<Record<string, unknown>>;

/** Model answers the client already fetched, used in order. They are treated as the client's own words. */
export function localThink(done: unknown[]): Think {
  let i = 0;
  return async (op, body) => {
    if (i >= done.length) throw new NeedLocal(op, body);
    const r = done[i++];
    if (!r || typeof r !== "object" || (r as { down?: unknown }).down) throw new EngineDown();
    return r as Record<string, unknown>;
  };
}
export const serverThink: Think = (op, body) => engine(`/${op}`, body, 90_000);

export class ApiError extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
  }
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Json = any;
export type Api = (method: "GET" | "POST" | "PATCH" | "PUT", path: string, body?: unknown) => Promise<Json>;

/** Every action goes through the normal routes with the caller's token, so their permissions and locks apply. */
export function apiAs(authorization: string, port: number): Api {
  return async (method, path, body) => {
    const res = await fetch(`http://127.0.0.1:${port}${path}`, {
      method,
      headers: { Authorization: authorization, ...(body === undefined ? {} : { "Content-Type": "application/json" }) },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(20_000),
    });
    const raw = await res.text();
    let data: Json = null;
    try {
      data = raw ? JSON.parse(raw) : null;
    } catch {
      data = null;
    }
    if (!res.ok) {
      const m = Array.isArray(data?.message) ? data.message.join(", ") : data?.message;
      throw new ApiError(res.status, String(m || res.statusText));
    }
    return data;
  };
}
