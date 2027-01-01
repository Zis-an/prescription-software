import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useAuth } from "../lib/auth";
import { useT } from "../lib/i18n";
import { getOrgPublicCached, subscribeOrgPublic } from "../lib/orgControls";
import { AdvancedLocked, AdvancedReport } from "./AdvancedReport";
import { Overview } from "./Overview";
import "./reports.css";

/** Reports: an overview in every plan, and the Advanced report in the plans that have it. */
export function ReportsPage() {
  const tr = useT();
  const { session } = useAuth();
  const chambers = session?.chambers ?? [];
  const [chamberId, setChamberId] = useState("");
  // The open tab is in the address, so a reload or a link keeps it.
  const [params, setParams] = useSearchParams();
  const advanced = params.get("tab") === "advanced";
  const [allowed, setAllowed] = useState(() => getOrgPublicCached().features.advancedReports);
  useEffect(() => subscribeOrgPublic(() => setAllowed(getOrgPublicCached().features.advancedReports)), []);

  return (
    <div className="rp">
      <header className="rp-head">
        <h1>{tr("navReports")}</h1>
        {chambers.length > 1 && (
          <select aria-label="Chamber" value={chamberId} onChange={(e) => setChamberId(e.target.value)}>
            <option value="">All chambers</option>
            {chambers.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        )}
      </header>
      <div className="rp-tabs" role="group" aria-label="Report">
        <button type="button" aria-pressed={!advanced} className={advanced ? "" : "is-on"} onClick={() => setParams({}, { replace: true })}>
          Overview
        </button>
        <button type="button" aria-pressed={advanced} className={advanced ? "is-on" : ""} onClick={() => setParams({ tab: "advanced" }, { replace: true })}>
          Advanced
          {!allowed && (
            <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" strokeWidth="2.2" role="img" aria-label="Not in your plan">
              <rect x="5" y="11" width="14" height="9" rx="2" />
              <path d="M8 11V8a4 4 0 0 1 8 0v3" />
            </svg>
          )}
        </button>
      </div>
      {!advanced ? <Overview chamberId={chamberId} /> : allowed ? <AdvancedReport chamberId={chamberId} /> : <AdvancedLocked />}
    </div>
  );
}
