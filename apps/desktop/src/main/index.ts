import { app, BrowserWindow, dialog, session, systemPreferences } from "electron";
import { installBluetoothChooser } from "./bluetooth";
import { registerIpcHandlers } from "./ipc";
import { initLocalDb } from "./local-db";
import { buildAppMenu } from "./menu";
import { ensureDataDirs } from "./paths";
import { ensureLocalLlm } from "./llm-local";
import { ensureLocalStt } from "./speech-local";
import { initAutoUpdater } from "./updater";
import { stopVoiceLocal } from "./voice-local";
import { createMainWindow, getPanelWindows, openPanelWindow } from "./window";
import type { PanelKind } from "./paths";

app.setName("Clinical OS");
// Helps Windows Privacy → Microphone list this app (packaged builds show "Clinical OS";
// unpackaged `electron .` often still appears as "Electron").
if (process.platform === "win32") {
  app.setAppUserModelId("bd.clinicalos.desktop");
}

// Single instance — important for offline DB / sync locks later
const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
}

let mainWindow: BrowserWindow | null = null;

const ENTRY = process.env.CLINICAL_OS_ENTRY || "login";
const REMOTE = process.env.CLINICAL_OS_URL;

function getWindow(): BrowserWindow | null {
  return mainWindow;
}

/** Headset mic + device location (auto chamber) — grant in-app for Chromium APIs. */
function installMediaPermissions(): void {
  const allow = (permission: string) =>
    permission === "media" ||
    permission === "microphone" ||
    permission === "audioCapture" ||
    permission === "mediaKeySystem" ||
    permission === "geolocation" ||
    // Copy buttons and the full-screen anatomy / waiting-room views.
    permission === "clipboard-sanitized-write" ||
    permission === "fullscreen" ||
    // Receipt printers
    permission === "bluetooth";

  session.defaultSession.setPermissionCheckHandler((_wc, permission) => allow(permission));
  session.defaultSession.setPermissionRequestHandler((_wc, permission, callback) => {
    callback(allow(permission));
  });

  if (process.platform === "darwin") {
    void (async () => {
      try {
        if (systemPreferences.getMediaAccessStatus("microphone") !== "granted") {
          await systemPreferences.askForMediaAccess("microphone");
        }
      } catch (err) {
        console.warn("[permissions] microphone ask failed", err);
      }
    })();
  } else if (process.platform === "win32") {
    try {
      const status = systemPreferences.getMediaAccessStatus("microphone");
      if (status !== "granted") {
        console.warn(
          `[permissions] Microphone is "${status}". Windows Settings → Privacy → Microphone: enable desktop apps, then allow “Clinical OS” (installer) or “Electron” (dev npm start). Browser Mic uses Chrome/Edge in that list.`
        );
      }
    } catch {
      /* older Electron builds */
    }
  }
}

async function boot(): Promise<void> {
  ensureDataDirs();
  installMediaPermissions();
  await initLocalDb();
  registerIpcHandlers(getWindow, ENTRY);
  buildAppMenu(getWindow);

  mainWindow = createMainWindow({
    entry: ENTRY,
    remoteUrl: REMOTE,
  });

  // Selective panels: CLINICAL_OS_OPEN_PANELS=assistant,pharmacy (comma/space list).
  // Or CLINICAL_OS_OPEN_ALL=1 opens every role panel beside Doctor.
  const panelList = String(process.env.CLINICAL_OS_OPEN_PANELS || "").trim();
  if (panelList) {
    const allowed = new Set<PanelKind>(["admin", "assistant", "patient", "pharmacy", "store"]);
    for (const raw of panelList.split(/[,+\s]+/)) {
      const kind = raw.trim().toLowerCase() as PanelKind;
      if (allowed.has(kind)) openPanelWindow(kind).catch(console.error);
    }
  } else if (String(process.env.CLINICAL_OS_OPEN_ALL || "").trim() === "1") {
    const all: PanelKind[] = ["admin", "assistant", "patient", "pharmacy", "store"];
    for (const kind of all) openPanelWindow(kind).catch(console.error);
  }

  initAutoUpdater(getWindow);

  // Local AI bootstrap (desktop only): Whisper STT + Ollama/Gemma assistant.
  // First run installs deps / downloads models once into userData / Ollama store.
  void ensureLocalStt().then((ok) => {
    if (ok) console.info("[stt] local faster-whisper ready (model downloaded if needed)");
    else console.info("[stt] local sidecar not ready — Mic falls back to Chrome/Edge or Windows SAPI");
  });
  void ensureLocalLlm().then((ok) => {
    if (ok) console.info("[llm] local Ollama/Gemma ready");
    else console.info("[llm] local LLM not ready — Helper uses API wording only");
  });

  mainWindow.on("closed", () => {
    mainWindow = null;
  });
}

app.on("web-contents-created", (_event, contents) => {
  installBluetoothChooser(contents);
  // A page with unsaved changes holds the window; Electron asks nothing by itself, so closing would silently fail.
  contents.on("will-prevent-unload", (event) => {
    const opts = {
      type: "question" as const,
      buttons: ["Leave", "Stay"],
      defaultId: 1,
      cancelId: 1,
      title: "Unsaved changes",
      message: "Leave without saving your changes?",
    };
    const win = BrowserWindow.fromWebContents(contents);
    if ((win ? dialog.showMessageBoxSync(win, opts) : dialog.showMessageBoxSync(opts)) === 0) event.preventDefault();
  });
  contents.on("preload-error", (_e, preloadPath, error) => {
    console.error("[preload-error]", preloadPath, error);
  });
});

// app.quit() is asynchronous: a second instance must not boot in the meantime.
if (gotLock) {
  app
    .whenReady()
    .then(() => boot())
    .catch((err) => {
      console.error("[boot] failed", err);
      if (mainWindow) return;
      // Without a window the process would stay alive unseen and hold the lock.
      dialog.showErrorBox("Clinical OS could not start", err instanceof Error ? err.message : String(err));
      app.quit();
    });
}

app.on("second-instance", () => {
  // The doctor window may be closed while a panel is still open.
  const win = mainWindow ?? getPanelWindows()[0];
  if (win) {
    if (win.isMinimized()) win.restore();
    win.focus();
  }
});

app.on("will-quit", stopVoiceLocal);

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});

app.on("activate", () => {
  // Recreate window only — avoid re-registering IPC handlers via full boot().
  if (BrowserWindow.getAllWindows().length === 0) {
    mainWindow = createMainWindow({
      entry: ENTRY,
      remoteUrl: REMOTE,
    });
    mainWindow.on("closed", () => {
      mainWindow = null;
    });
  }
});
