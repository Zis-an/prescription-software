import type { Chamber } from "../api/types";

const PREF_KEY = "cos.doctor.geoChamberAuto";
/** Legacy key from the old 20‑minute manual pause — cleared so it cannot resurrect. */
const LEGACY_MANUAL_UNTIL_KEY = "cos.doctor.geoChamberManualUntil";

export type GeoChamberStatus =
  | "off"
  | "offline"
  | "denied"
  | "unsupported"
  | "watching"
  | "matched"
  | "out_of_range";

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
    // Drop any leftover pause timer from older builds.
    localStorage.removeItem(LEGACY_MANUAL_UNTIL_KEY);
  } catch {
    /* ignore */
  }
}

/** Clear legacy pause storage (no longer used). */
export function clearGeoChamberManualPause() {
  try {
    localStorage.removeItem(LEGACY_MANUAL_UNTIL_KEY);
  } catch {
    /* ignore */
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
      return "Auto chamber off";
    case "offline":
      return "Offline · chamber stays as set";
    case "denied":
      return "Location blocked";
    case "unsupported":
      return "No location on this device";
    case "matched":
      return chamberName ? `At · ${chamberName}` : "At chamber";
    case "out_of_range":
      return "Outside chamber area";
    case "watching":
    default:
      return "Finding your chamber…";
  }
}
