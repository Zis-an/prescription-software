import { BrowserWindow, shell, type WebContents } from "electron";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import {
  DOCTOR_VITE_DEV_URL,
  PanelKind,
  resolveDoctorLoadTarget,
  resolveDoctorPage,
  resolvePanelLoadTarget,
} from "./paths";
import { isGatewayHost } from "./payment-rules";
import { openPayment } from "./payment-window";
import type { PaymentResult } from "../shared/types";
import { resolveApiBase } from "./resolve-api-base";

export interface CreateWindowOptions {
  entry: string;
  remoteUrl?: string;
}

const panelWindows = new Map<PanelKind, BrowserWindow>();

function basePrefs() {
  // sandbox:false keeps contextIsolation + no nodeIntegration (renderer stays locked down)
  // but allows the CJS preload to `require('../shared/channels')`. With sandbox:true the
  // preload often fails silently and `window.clinicalOSDesktop` never appears — Mic then
  // falls through to Chromium Web Speech ("network" / Google STT) inside Electron.
  return {
    preload: path.join(__dirname, "..", "preload", "index.js"),
    contextIsolation: true,
    nodeIntegration: false,
    sandbox: false,
    spellcheck: true,
  } as const;
}

function iconPath() {
  return path.join(__dirname, "..", "..", "resources", "icon.png");
}

function parseUrl(raw: string): URL | null {
  try {
    return new URL(raw);
  } catch {
    return null;
  }
}

function openOutside(url: string): void {
  if (/^(https?|mailto|tel):/i.test(url)) shell.openExternal(url).catch((err) => console.warn("[window] openExternal failed", err));
}

/**
 * Pages in these windows get the desktop bridge (session token, local DB), so only
 * the app's own pages may load in them. Other links open in the system browser.
 */
function trustCheck(homes: string[]): (raw: string) => boolean {
  const roots = homes.map(parseUrl).filter((u): u is URL => !!u);
  const norm = (p: string) => (process.platform === "win32" ? p.toLowerCase() : p);
  return (raw: string): boolean => {
    const u = parseUrl(raw);
    if (!u) return false;
    return roots.some((home) => {
      if (u.protocol !== home.protocol) return false;
      if (u.protocol === "http:" || u.protocol === "https:") return u.origin === home.origin;
      if (u.protocol !== "file:") return false;
      try {
        const dir = norm(path.dirname(fileURLToPath(home))) + path.sep;
        return norm(path.resolve(fileURLToPath(u))).startsWith(dir);
      } catch {
        return false;
      }
    });
  };
}

function guardNavigation(contents: WebContents, homes: string[], leave: (url: string) => void = openOutside): void {
  const trusted = trustCheck(homes);
  const guard = (wc: WebContents) => {
    wc.setWindowOpenHandler(({ url }) => {
      // The waiting-room screen opens blank first, then goes to its own page.
      if (!url || url === "about:blank" || trusted(url)) return { action: "allow" };
      leave(url);
      return { action: "deny" };
    });
    wc.on("will-navigate", (event, url) => {
      if (trusted(url)) return;
      event.preventDefault();
      leave(url);
    });
    wc.on("will-redirect", (event) => {
      if (!event.isMainFrame || trusted(event.url)) return;
      event.preventDefault();
      leave(event.url);
    });
    wc.on("did-create-window", (child) => guard(child.webContents));
  };
  guard(contents);
}

const homeOf = (target: { type: "file" | "url"; target: string }) =>
  target.type === "file" ? pathToFileURL(target.target).href : target.target;

function injectApiUrl(win: BrowserWindow) {
  const api = resolveApiBase(win.webContents.getURL());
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
  guardNavigation(
    win.webContents,
    options.remoteUrl
      ? [options.remoteUrl]
      : [homeOf(resolveDoctorLoadTarget("login.html")), pathToFileURL(resolveDoctorPage("login.html")).href, DOCTOR_VITE_DEV_URL]
  );

  // Prefer Vite same-origin `/api` when loading :5177 so CORS/PNA never blocks medicine search.
  win.webContents.on("dom-ready", () => injectApiUrl(win));
  win.webContents.on("did-finish-load", () => injectApiUrl(win));

  // The waiting-room screen opens as a child window and needs the API address too.
  win.webContents.on("did-create-window", (child) => {
    child.webContents.on("dom-ready", () => injectApiUrl(child));
  });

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
      // Client visit: keep doctor as starter only (never leftover full dist / workbench).
      if (String(process.env.CLINICAL_OS_DOCTOR_STARTER || "").trim() === "1") {
        try {
          await win.loadURL(`${DOCTOR_VITE_DEV_URL}/#/starter`);
          win.setTitle("Clinical OS — Doctor (starter)");
        } catch (err) {
          console.error("Failed to load doctor starter beside panel:", err);
        }
        return;
      }
      // Keep doctor shell as main (Vite :5177 / dist — same as ENTRY=doctor)
      try {
        const doctorTarget = resolveDoctorLoadTarget("login.html");
        if (doctorTarget.type === "url") {
          await win.loadURL(doctorTarget.target);
        } else {
          await win.loadFile(doctorTarget.target);
        }
      } catch (err) {
        console.error("Failed to load doctor UI beside panel:", err);
        await win.loadFile(resolveDoctorPage("login.html")).catch(() => undefined);
      }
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

  load().catch((err) => console.error("Failed to load window:", err));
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

  win.webContents.on("dom-ready", () => injectApiUrl(win));
  win.webContents.on("did-finish-load", () => injectApiUrl(win));
  // Known at once, so a second request while it loads does not open another.
  panelWindows.set(kind, win);

  const target = resolvePanelLoadTarget(kind);
  const home = homeOf(target);
  if (kind === "store") {
    storeTrust = trustCheck([home]);
    // A store build from before openPayment still navigates to the gateway.
    guardNavigation(win.webContents, [home], (url) => {
      if (!isGatewayHost(url)) return openOutside(url);
      openPayment(win, url)
        .then(({ pay, tran }) => {
          if (win.isDestroyed() || ["closed", "busy", "error"].includes(pay)) return;
          const back = new URL(home);
          back.search = new URLSearchParams({ pay, tran }).toString();
          return win.loadURL(back.href);
        })
        .catch((err) => console.warn("[payment] failed", err));
    });
  } else {
    guardNavigation(win.webContents, [home]);
  }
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

  return win;
}

let storeTrust: (raw: string) => boolean = () => false;

/** Only the store panel's own page may start a payment. */
export function payFromStore(sender: WebContents, url: unknown, tranId: unknown): Promise<PaymentResult> {
  const store = panelWindows.get("store");
  if (!store || store.isDestroyed() || store.webContents !== sender || !storeTrust(sender.getURL())) {
    return Promise.reject(new Error("Payment is only available in the store"));
  }
  return openPayment(store, url, tranId);
}

export function getPanelWindows(): BrowserWindow[] {
  return [...panelWindows.values()].filter((w) => !w.isDestroyed());
}
