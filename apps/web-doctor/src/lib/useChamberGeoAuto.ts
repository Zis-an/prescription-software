import { useEffect, useRef, useState } from "react";
import type { Chamber } from "../api/types";
import {
  clearGeoChamberManualPause,
  isGeoChamberAutoEnabled,
  labelForGeoStatus,
  pickChamberForLocation,
  type GeoChamberStatus,
} from "./chamberGeo";

type Args = {
  chambers: Chamber[];
  activeChamberId: string | null;
  setChamber: (id: string) => void;
  enabled?: boolean;
  onAutoSwitch?: (chamber: Chamber, distanceM: number) => void;
};

export function useChamberGeoAuto({
  chambers,
  activeChamberId,
  setChamber,
  enabled = true,
  onAutoSwitch,
}: Args) {
  const [status, setStatus] = useState<GeoChamberStatus>("watching");
  const [matchedName, setMatchedName] = useState("");
  const [matchedChamberId, setMatchedChamberId] = useState<string | null>(null);
  const [prefTick, setPrefTick] = useState(0);
  const lastApplied = useRef<string | null>(null);
  const activeIdRef = useRef(activeChamberId);
  const chambersRef = useRef(chambers);
  const setChamberRef = useRef(setChamber);
  const onAutoSwitchRef = useRef(onAutoSwitch);

  activeIdRef.current = activeChamberId;
  chambersRef.current = chambers;
  setChamberRef.current = setChamber;
  onAutoSwitchRef.current = onAutoSwitch;

  useEffect(() => {
    const onPref = () => setPrefTick((n) => n + 1);
    window.addEventListener("cos:geo-chamber-pref", onPref);
    return () => window.removeEventListener("cos:geo-chamber-pref", onPref);
  }, []);

  useEffect(() => {
    clearGeoChamberManualPause();

    if (!enabled || !isGeoChamberAutoEnabled()) {
      setStatus("off");
      setMatchedName("");
      setMatchedChamberId(null);
      lastApplied.current = null;
      return;
    }

    const hasPins = chambersRef.current.some(
      (c) => c.isActive && c.latitude != null && c.longitude != null
    );
    if (!hasPins) {
      setStatus("out_of_range");
      setMatchedName("");
      setMatchedChamberId(null);
      return;
    }

    if (typeof navigator === "undefined" || !("geolocation" in navigator)) {
      setStatus("unsupported");
      setMatchedChamberId(null);
      return;
    }

    let watchId: number | null = null;
    let cancelled = false;

    const applyPosition = (lat: number, lon: number) => {
      if (cancelled) return;
      if (typeof navigator !== "undefined" && navigator.onLine === false) {
        setStatus("offline");
        setMatchedChamberId(null);
        return;
      }
      const hit = pickChamberForLocation(chambersRef.current, lat, lon);
      if (!hit) {
        setStatus("out_of_range");
        setMatchedName("");
        setMatchedChamberId(null);
        return;
      }
      setMatchedName(hit.chamber.name);
      setMatchedChamberId(hit.chamber.id);
      setStatus("matched");
      if (hit.chamber.id === activeIdRef.current) {
        lastApplied.current = hit.chamber.id;
        return;
      }
      if (lastApplied.current === hit.chamber.id) return;
      lastApplied.current = hit.chamber.id;
      setChamberRef.current(hit.chamber.id);
      onAutoSwitchRef.current?.(hit.chamber, hit.distanceM);
    };

    const startWatch = () => {
      if (cancelled) return;
      if (typeof navigator !== "undefined" && navigator.onLine === false) {
        setStatus("offline");
        setMatchedChamberId(null);
        return;
      }
      setStatus("watching");
      watchId = navigator.geolocation.watchPosition(
        (pos) => {
          applyPosition(pos.coords.latitude, pos.coords.longitude);
        },
        (err) => {
          if (cancelled) return;
          setMatchedChamberId(null);
          if (err.code === err.PERMISSION_DENIED) setStatus("denied");
          else setStatus("watching");
        },
        {
          enableHighAccuracy: true,
          maximumAge: 30_000,
          timeout: 20_000,
        }
      );
    };

    const onOnline = () => {
      if (watchId != null) {
        navigator.geolocation.clearWatch(watchId);
        watchId = null;
      }
      startWatch();
    };
    const onOffline = () => {
      setStatus("offline");
      setMatchedChamberId(null);
      if (watchId != null) {
        navigator.geolocation.clearWatch(watchId);
        watchId = null;
      }
    };

    startWatch();
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);

    return () => {
      cancelled = true;
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
      if (watchId != null) navigator.geolocation.clearWatch(watchId);
    };
  }, [enabled, prefTick, chambers.length]);

  /** When auto is on and GPS has locked you to a chamber, block manual chamber changes. */
  const chamberSelectLocked =
    enabled &&
    isGeoChamberAutoEnabled() &&
    status === "matched" &&
    Boolean(matchedChamberId);

  return {
    status,
    matchedName,
    matchedChamberId,
    chamberSelectLocked,
    label: labelForGeoStatus(status, matchedName),
  };
}
