/**
 * Resolve the Nest API base used by packaged/desktop shells.
 * Keep in sync with window.ts inject logic (env first, then Vite proxy ports).
 */
export function resolveApiBase(pageUrl?: string): string {
  if (process.env.CLINICAL_OS_API_URL) {
    return process.env.CLINICAL_OS_API_URL.replace(/\/$/, "");
  }
  const candidates = [pageUrl || "", process.env.CLINICAL_OS_URL || ""];
  for (const raw of candidates) {
    const m = raw.match(/^(https?:\/\/(?:localhost|127\.0\.0\.1)):(\d+)\b/i);
    if (m) {
      const port = Number(m[2]);
      // Doctor :5177, role panels :5173–5176, store :5180 — all proxy /api → Nest
      if ((port >= 5173 && port <= 5177) || port === 5180) {
        return `${m[1]}:${port}/api`;
      }
    }
  }
  return "http://127.0.0.1:3001";
}

/**
 * electron-updater runs in the Electron main process (not the Vite browser proxy).
 * Feed files are mounted at Nest `/updates/desktop`, not under `/api`.
 */
export function resolveUpdateFeedUrl(pageUrl?: string): string {
  const explicit = process.env.CLINICAL_OS_UPDATE_URL?.trim();
  if (explicit) return explicit.replace(/\/$/, "");

  const api = resolveApiBase(pageUrl).replace(/\/$/, "");
  // Vite injects http://127.0.0.1:517x/api — updater must hit Nest directly.
  const viteProxy = api.match(
    /^(https?:\/\/(?:localhost|127\.0\.0\.1)):(\d+)\/api$/i
  );
  if (viteProxy) {
    const port = Number(viteProxy[2]);
    if ((port >= 5173 && port <= 5177) || port === 5180) {
      const nestPort = process.env.API_PORT || "3001";
      return `http://127.0.0.1:${nestPort}/updates/desktop`;
    }
  }

  // If API base is .../api (path-prefixed gateway), feed stays as sibling /updates/desktop
  // on the same origin when possible; otherwise append under the API host.
  if (/\/api$/i.test(api)) {
    const origin = api.replace(/\/api$/i, "");
    return `${origin}/updates/desktop`;
  }

  return `${api}/updates/desktop`;
}
