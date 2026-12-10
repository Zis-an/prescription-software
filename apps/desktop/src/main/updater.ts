import { BrowserWindow, dialog, Notification } from "electron";
import { autoUpdater, type UpdateInfo } from "electron-updater";
import { app } from "electron";
import { resolveUpdateFeedUrl } from "./resolve-api-base";

export type UpdateState = {
  status:
    | "idle"
    | "checking"
    | "available"
    | "not-available"
    | "downloading"
    | "downloaded"
    | "error"
    | "disabled";
  message: string;
  version?: string;
  progress?: number;
};

let state: UpdateState = {
  status: "idle",
  message: "Auto-update idle",
};

let getWindow: (() => BrowserWindow | null) | null = null;
let activeFeedUrl = "";

export function getUpdateState(): UpdateState {
  return { ...state };
}

function setState(next: Partial<UpdateState>) {
  state = { ...state, ...next };
}

function notifyUser(title: string, body: string) {
  try {
    if (Notification.isSupported()) {
      new Notification({ title, body }).show();
    }
  } catch {
    /* ignore */
  }
}

function applyFeedUrl(): string {
  const feed = resolveUpdateFeedUrl();
  activeFeedUrl = feed;
  autoUpdater.setFeedURL({ provider: "generic", url: feed });
  return feed;
}

/** Wire electron-updater. No-op in unpackaged/dev unless CLINICAL_OS_UPDATE_FORCE=1. */
export function initAutoUpdater(getter: () => BrowserWindow | null): void {
  getWindow = getter;

  const force = process.env.CLINICAL_OS_UPDATE_FORCE === "1";
  if (!app.isPackaged && !force) {
    setState({ status: "disabled", message: "Auto-update only runs in packaged builds" });
    return;
  }

  applyFeedUrl();

  autoUpdater.autoDownload = true;
  autoUpdater.autoInstallOnAppQuit = true;

  autoUpdater.on("checking-for-update", () => {
    setState({ status: "checking", message: "Checking for updates…" });
  });

  autoUpdater.on("update-available", (info: UpdateInfo) => {
    setState({
      status: "available",
      message: `Update ${info.version} available — downloading…`,
      version: info.version,
    });
    notifyUser("Clinical OS update", `Version ${info.version} is downloading.`);
  });

  autoUpdater.on("update-not-available", () => {
    setState({ status: "not-available", message: "You are on the latest version" });
  });

  autoUpdater.on("download-progress", (p) => {
    setState({
      status: "downloading",
      message: `Downloading update… ${Math.round(p.percent)}%`,
      progress: p.percent,
    });
  });

  autoUpdater.on("update-downloaded", (info: UpdateInfo) => {
    setState({
      status: "downloaded",
      message: `Update ${info.version} ready — restart to install`,
      version: info.version,
      progress: 100,
    });
    const win = getWindow?.() || undefined;
    void dialog
      .showMessageBox(win as BrowserWindow, {
        type: "info",
        title: "Update ready",
        message: `Clinical OS ${info.version} downloaded.`,
        detail: "Restart now to install? You can also restart later from Help → Check for updates.",
        buttons: ["Restart now", "Later"],
        defaultId: 0,
        cancelId: 1,
      })
      .then((res) => {
        if (res.response === 0) autoUpdater.quitAndInstall();
      });
  });

  autoUpdater.on("error", (err) => {
    setState({
      status: "error",
      message: err?.message || String(err),
    });
  });

  // Quiet check shortly after boot
  setTimeout(() => {
    void checkForUpdates(false);
  }, 8_000);
}

export async function checkForUpdates(interactive: boolean): Promise<UpdateState> {
  if (state.status === "disabled") {
    if (interactive) {
      const win = getWindow?.() || undefined;
      await dialog.showMessageBox(win as BrowserWindow, {
        type: "info",
        title: "Updates",
        message: "Auto-update is disabled in development builds.",
        detail:
          "Package a release (`npm run dist:win`), publish with scripts/publish-desktop-update.ps1, then install the .exe. Dev shells never auto-update.",
      });
    }
    return getUpdateState();
  }

  try {
    applyFeedUrl();
    setState({ status: "checking", message: "Checking for updates…" });
    const result = await autoUpdater.checkForUpdates();
    if (!result?.updateInfo && interactive && state.status === "not-available") {
      const win = getWindow?.() || undefined;
      await dialog.showMessageBox(win as BrowserWindow, {
        type: "info",
        title: "Updates",
        message: "You are on the latest version.",
        detail: `Feed: ${activeFeedUrl}`,
      });
    }
    if (state.status === "downloaded" && interactive) {
      autoUpdater.quitAndInstall();
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    setState({ status: "error", message });
    if (interactive) {
      const win = getWindow?.() || undefined;
      await dialog.showMessageBox(win as BrowserWindow, {
        type: "error",
        title: "Update check failed",
        message,
        detail: feedHint(),
      });
    }
  }
  return getUpdateState();
}

function feedHint() {
  const feed = activeFeedUrl || resolveUpdateFeedUrl();
  return `Feed: ${feed}\nPublish a build with scripts/publish-desktop-update.ps1 (API must serve /updates/desktop/latest.yml).`;
}
