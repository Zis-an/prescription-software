import { BrowserWindow } from "electron";
import path from "node:path";
import {
  PanelKind,
  resolveDoctorLoadTarget,
  resolveDoctorPage,
  resolvePanelLoadTarget,
} from "./paths";

export interface CreateWindowOptions {
  entry: string;
  remoteUrl?: string;
}

const panelWindows = new Map<PanelKind, BrowserWindow>();

function basePrefs() {
  return {
    preload: path.join(__dirname, "..", "preload", "index.js"),
    contextIsolation: true,
    nodeIntegration: false,
    sandbox: true,
    spellcheck: true,
  } as const;
}

function iconPath() {
  return path.join(__dirname, "..", "..", "resources", "icon.png");
}

/** Prefer Vite same-origin `/api` when the window is on a localhost Vite port. */
function resolveInjectedApiUrl(pageUrl?: string): string {
  if (process.env.CLINICAL_OS_API_URL) {
    return process.env.CLINICAL_OS_API_URL.replace(/\/$/, "");
  }
  const candidates = [
    pageUrl || "",
    process.env.CLINICAL_OS_URL || "",
  ];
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

function injectApiUrl(win: BrowserWindow) {
  const api = resolveInjectedApiUrl(win.webContents.getURL());
  const patient =
    process.env.CLINICAL_OS_PATIENT_URL ||
    "http://127.0.0.1:5175";
  win.webContents
    .executeJavaScript(
      `window.CLINICAL_OS_API_URL = ${JSON.stringify(api)};
       window.CLINICAL_OS_PATIENT_URL = window.CLINICAL_OS_PATIENT_URL || ${JSON.stringify(patient)};`
    )
    .catch(() => undefined);
}

export function createMainWindow(options: CreateWindowOptions): BrowserWindow {
  const win = new BrowserWindow({
    width: 1366,
    height: 840,
    minWidth: 1024,
    minHeight: 640,
    title:
      options.entry === "starter"
        ? "Clinical OS — Doctor (starter)"
        : "Clinical OS — Doctor",
    backgroundColor: "#e8efeb",
    icon: iconPath(),
    show: false,
    webPreferences: basePrefs(),
  });

  win.once("ready-to-show", () => win.show());

  // Prefer Vite same-origin `/api` when loading :5177 so CORS/PNA never blocks medicine search.
  win.webContents.on("dom-ready", () => injectApiUrl(win));
  win.webContents.on("did-finish-load", () => injectApiUrl(win));

  const load = async () => {
    if (options.remoteUrl) {
      await win.loadURL(options.remoteUrl);
      return;
    }

    // Bare medicines + Rx slice for client kickoff demos.
    if (options.entry === "starter") {
      try {
        const doctorTarget = resolveDoctorLoadTarget("index.html");
        if (doctorTarget.type === "url") {
          await win.loadURL(`${doctorTarget.target.replace(/\/$/, "")}/#/starter`);
        } else {
          await win.loadFile(doctorTarget.target, { hash: "/starter" });
        }
      } catch (err) {
        console.error("Failed to load starter UI:", err);
        await win.loadURL(
          `data:text/html,${encodeURIComponent(
            `<h1>Clinical OS</h1><p>Could not load starter. Start apps/web-doctor with VITE_STARTER=1 on :5177.</p><pre>${String(err)}</pre>`
          )}`
        );
      }
      return;
    }

    const page =
      options.entry === "workbench" || options.entry === "doctor"
        ? "workbench.html"
        : options.entry === "patients"
          ? "patients.html"
          : options.entry === "queue"
            ? "queue.html"
            : options.entry === "admin"
              ? null
              : "login.html";

    if (
      options.entry === "admin" ||
      options.entry === "assistant" ||
      options.entry === "patient" ||
      options.entry === "pharmacy" ||
      options.entry === "store"
    ) {
      await openPanelWindow(options.entry);
      // Still load doctor login as main
      await win.loadFile(resolveDoctorPage("login.html"));
      return;
    }

    try {
      const doctorTarget = resolveDoctorLoadTarget(page || "login.html");
      if (doctorTarget.type === "url") {
        await win.loadURL(doctorTarget.target);
      } else {
        await win.loadFile(doctorTarget.target);
      }
    } catch (err) {
      console.error("Failed to load doctor UI:", err);
      await win.loadURL(
        `data:text/html,${encodeURIComponent(
          `<h1>Clinical OS</h1><p>Could not load UI. Run from repo root and ensure doctor templates exist, or start apps/web-doctor (port 5177) with CLINICAL_OS_DOCTOR_UI=vite.</p><pre>${String(err)}</pre>`
        )}`
      );
    }
  };

  void load();
  return win;
}

const PANEL_TITLES: Record<PanelKind, string> = {
  admin: "Clinical OS — Admin",
  assistant: "Clinical OS — Assistant",
  patient: "Clinical OS — Patient",
  pharmacy: "Clinical OS — Pharmacy",
  store: "Clinical OS — Store",
};

export async function openPanelWindow(kind: PanelKind): Promise<BrowserWindow> {
  const existing = panelWindows.get(kind);
  if (existing && !existing.isDestroyed()) {
    if (existing.isMinimized()) existing.restore();
    existing.focus();
    return existing;
  }

  const win = new BrowserWindow({
    width: 1200,
    height: 800,
    minWidth: 900,
    minHeight: 600,
    title: PANEL_TITLES[kind],
    backgroundColor: "#f4f7f5",
    icon: iconPath(),
    show: false,
    webPreferences: basePrefs(),
  });

  win.once("ready-to-show", () => win.show());
  win.on("closed", () => {
    panelWindows.delete(kind);
  });

  const target = resolvePanelLoadTarget(kind);
  try {
    if (target.type === "file") {
      await win.loadFile(target.target);
    } else {
      await win.loadURL(target.target);
    }
  } catch (err) {
    console.error(`Failed to load ${kind} panel:`, err);
    await win.loadURL(
      `data:text/html,${encodeURIComponent(
        `<h1>${PANEL_TITLES[kind]}</h1>
         <p>Panel UI not found. Build it first:</p>
         <pre>cd apps/web-${kind} && npm install && npm run build</pre>
         <p>Or start the Vite dev server on port for hot reload.</p>
         <pre>${String(err)}</pre>`
      )}`
    );
  }

  win.webContents.on("dom-ready", () => injectApiUrl(win));
  win.webContents.on("did-finish-load", () => injectApiUrl(win));

  panelWindows.set(kind, win);
  return win;
}

export function getPanelWindows(): BrowserWindow[] {
  return [...panelWindows.values()].filter((w) => !w.isDestroyed());
}
