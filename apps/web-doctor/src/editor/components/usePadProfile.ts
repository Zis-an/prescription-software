import { useEffect, useMemo, useState } from "react";
import { useAuth } from "../../lib/auth";
import { onSignal } from "../../lib/realtime";
import { cachedDefaultProfile, resolveDefaultProfile } from "../../print-profiles/api";
import { builtInConfig } from "../../print-profiles/defaults";
import type { PrintProfile, PrintProfileConfig } from "../../print-profiles/types";

/**
 * The profile the chamber prints with, else the built-in layout on its paper.
 * Starts from the copy on this device, so the pad does not change size while
 * the page opens, and follows changes made on the print profile page.
 */
export function usePadProfile(chamberId: string | null | undefined): PrintProfileConfig {
  const { session } = useAuth();
  const paper = session?.chambers.find((c) => c.id === chamberId)?.paperDefault;
  const [loaded, setLoaded] = useState<{ chamberId: typeof chamberId; profile: PrintProfile | null } | null>(null);
  useEffect(() => {
    let live = true;
    let sequence = 0;
    const load = () => {
      const mine = ++sequence;
      void resolveDefaultProfile(chamberId).then((profile) => {
        if (live && mine === sequence) setLoaded({ chamberId, profile });
      });
    };
    load();
    const stop = onSignal(["layout"], load);
    return () => {
      live = false;
      stop();
    };
  }, [chamberId]);
  const cached = useMemo(() => cachedDefaultProfile(chamberId), [chamberId]);
  const profile = loaded && loaded.chamberId === chamberId ? loaded.profile : cached;
  return useMemo(() => profile?.config ?? builtInConfig(paper), [profile, paper]);
}
