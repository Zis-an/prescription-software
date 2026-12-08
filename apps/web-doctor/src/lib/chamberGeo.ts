import type { Chamber } from "../api/types";

const PREF_KEY = "cos.doctor.geoChamberAuto";
const MANUAL_UNTIL_KEY = "cos.doctor.geoChamberManualUntil";

export type GeoChamberStatus =
  | "off"
  | "offline"
  | "denied"
  | "unsupported"
  | "watching"
  | "matched"
  | "out_of_range"
  | "paused";

export function isGeoChamberAutoEnabled(): boolean {
  try {
    const raw = localStorage.getItem(PREF_KEY);
    if (raw == null) return true;
    return raw === "1" || raw.toLowerCase() === "true";
  } catch {
    return true;
  }
}

export function setGeoChamberAutoEnabled(on: boolean) {
  try {
    localStorage.setItem(PREF_KEY, on ? "1" : "0");
  } catch {
    /* ignore */
  }
}

export function pauseGeoChamberAuto(ms = 20 * 60 * 1000) {
  try {
    localStorage.setItem(MANUAL_UNTIL_KEY, String(Date.now() + ms));
  } catch {
    /* ignore */
  }
}

export function clearGeoChamberManualPause() {
  try {
    localStorage.removeItem(MANUAL_UNTIL_KEY);
  } catch {
    /* ignore */
  }
}

export function isGeoChamberManuallyPaused(): boolean {
  try {
    const until = Number(localStorage.getItem(MANUAL_UNTIL_KEY) || 0);
    return Number.isFinite(until) && until > Date.now();
  } catch {
    return false;
  }
}

/** Haversine distance in metres. */
export function distanceMeters(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const toRad = (d: number) => (d * Math.PI) / 180;
  const R = 6371000;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(a)));
}

export type ChamberGeoHit = {
  chamber: Chamber;
  distanceM: number;
  radiusM: number;
};

/** Nearest assigned chamber that has coords and contains the point in its geofence. */
export function pickChamberForLocation(
  chambers: Chamber[],
  lat: number,
  lon: number
): ChamberGeoHit | null {
  const hits: ChamberGeoHit[] = [];
  for (const chamber of chambers) {
    if (!chamber.isActive) continue;
    if (chamber.latitude == null || chamber.longitude == null) continue;
    const latC = Number(chamber.latitude);
    const lonC = Number(chamber.longitude);
    if (!Number.isFinite(latC) || !Number.isFinite(lonC)) continue;
    const radiusM =
      Number.isFinite(Number(chamber.geoRadiusM)) && Number(chamber.geoRadiusM) > 0
        ? Number(chamber.geoRadiusM)
        : 2000;
    const distanceM = distanceMeters(lat, lon, latC, lonC);
    if (distanceM <= radiusM) {
      hits.push({ chamber, distanceM, radiusM });
    }
  }
  if (!hits.length) return null;
  hits.sort((a, b) => a.distanceM - b.distanceM);
  return hits[0];
}

export function labelForGeoStatus(status: GeoChamberStatus, chamberName?: string): string {
  switch (status) {
    case "off":
      return "Geo chamber off";
    case "offline":
      return "Offline · chamber fixed";
    case "denied":
      return "Location blocked";
    case "unsupported":
      return "No location API";
    case "paused":
      return "Geo paused (manual)";
    case "matched":
      return chamberName ? `Auto · ${chamberName}` : "Auto chamber";
    case "out_of_range":
      return "Out of chamber range";
    case "watching":
    default:
      return "Locating chamber…";
  }
}
