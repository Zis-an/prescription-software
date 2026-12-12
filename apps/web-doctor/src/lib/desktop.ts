/** Thin wrapper around Electron preload (`window.clinicalOSDesktop`). */

export function isDesktop(): boolean {
  return typeof window !== "undefined" && !!window.clinicalOSDesktop;
}

export function desktopApi(): ClinicalOSDesktopApi | null {
  return window.clinicalOSDesktop ?? null;
}

export async function openExternal(url: string): Promise<void> {
  const api = desktopApi();
  if (api?.openExternal) {
    await api.openExternal(url);
    return;
  }
  window.open(url, "_blank", "noopener,noreferrer");
}

export async function reportSyncStatus(status: {
  state: "offline" | "syncing" | "online" | "error";
  pendingOps: number;
  lastSyncedAt: string | null;
  message?: string;
}): Promise<void> {
  await desktopApi()?.reportSyncStatus?.(status);
}
