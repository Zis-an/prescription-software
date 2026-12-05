import { BrowserWindow, ipcMain, shell, app } from "electron";
import fs from "node:fs/promises";
import path from "node:path";
import { IpcChannels } from "../shared/channels";
import type { AppInfo, PrintOptions, SyncStatus } from "../shared/types";
import { ensureDataDirs, resolveUiRoot } from "./paths";

/** Updated by renderer sync-engine via reportSyncStatus */
let syncStatus: SyncStatus = {
  state: "offline",
  pendingOps: 0,
  lastSyncedAt: null,
  message: "Waiting for sync engine…",
};

export function registerIpcHandlers(getWindow: () => BrowserWindow | null, entry: string): void {
  ipcMain.handle(IpcChannels.APP_INFO, async (): Promise<AppInfo> => ({
    name: "Clinical OS",
    version: app.getVersion(),
    platform: process.platform,
    isDesktop: true,
    electronVersion: process.versions.electron,
    entry,
  }));

  ipcMain.handle(IpcChannels.DATA_PATH, async () => ensureDataDirs().root);

  ipcMain.handle(IpcChannels.PRINT_ROOT, async () => resolveUiRoot("print"));

  ipcMain.handle(IpcChannels.READ_PRINT_ASSET, async (_event, relativePath: string) => {
    if (typeof relativePath !== "string" || !relativePath.trim()) {
      throw new Error("relativePath required");
    }
    const root = path.resolve(resolveUiRoot("print"));
    const normalized = relativePath.replace(/\\/g, "/").replace(/^\/+/, "");
    if (normalized.includes("..") || path.isAbsolute(normalized)) {
      throw new Error("Invalid print asset path");
    }
    const full = path.resolve(root, normalized);
    if (!full.startsWith(root + path.sep) && full !== root) {
      throw new Error("Print asset path escapes templates root");
    }
    return fs.readFile(full, "utf8");
  });

  ipcMain.handle(IpcChannels.SYNC_STATUS, async (): Promise<SyncStatus> => syncStatus);

  ipcMain.handle(IpcChannels.REPORT_SYNC_STATUS, async (_event, next: SyncStatus) => {
    syncStatus = {
      state: next?.state || "offline",
      pendingOps: Number(next?.pendingOps) || 0,
      lastSyncedAt: next?.lastSyncedAt ?? null,
      message: next?.message,
    };
  });

  ipcMain.handle(IpcChannels.PRINT, async (_event, options?: PrintOptions): Promise<boolean> => {
    const win = getWindow();
    if (!win) return false;

    return new Promise((resolve) => {
      win.webContents.print(
        {
          silent: options?.silent ?? false,
          printBackground: options?.printBackground ?? true,
          deviceName: options?.deviceName,
        },
        (success) => resolve(success)
      );
    });
  });

  ipcMain.handle(IpcChannels.OPEN_EXTERNAL, async (_event, url: string) => {
    if (typeof url !== "string" || !/^https?:\/\//i.test(url)) {
      throw new Error("Only http(s) URLs are allowed");
    }
    await shell.openExternal(url);
  });
}

/** Allow main-process code to update sync indicator later */
export function setSyncStatus(next: SyncStatus): void {
  syncStatus = next;
}
