/**
 * Desktop dictation entry: prefer real Chrome/Edge Web Speech (same quality as
 * assistant browser Mic), fall back to Windows SAPI when Chrome/Edge missing.
 */
import { dictateOnceChrome } from "./speech-chrome";
import { dictateOnceWindows, type DictateOnceResult } from "./speech-win";

export type DesktopDictateResult = DictateOnceResult & {
  engine: string;
};

export async function dictateOnceDesktop(opts?: {
  lang?: string;
  seconds?: number;
}): Promise<DesktopDictateResult> {
  const chrome = await dictateOnceChrome(opts);
  if (chrome.attempted) {
    return {
      ok: chrome.ok,
      transcript: chrome.transcript,
      error: chrome.error,
      engine: chrome.engine,
    };
  }
  // No Chrome/Edge binary — offline Windows SAPI (lower accuracy).
  return dictateOnceWindows(opts);
}
