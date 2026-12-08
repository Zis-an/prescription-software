import { useEffect, useState } from "react";
import { apiBase } from "../api/client";
import { getOrgPublicCached, loadOrgPublic, subscribeOrgPublic } from "../lib/orgControls";
import { openExternal } from "../lib/desktop";

type Props = {
  /** Large sticky brand unit on workbench; smaller on login. */
  variant?: "workbench" | "login";
};

function resolveSrc(url: string) {
  if (!url) return "";
  if (/^https?:\/\//i.test(url) || url.startsWith("data:")) return url;
  // Uploaded original creative — API serves exact bytes from disk (no recompression).
  if (url.startsWith("/org/")) {
    return `${apiBase().replace(/\/$/, "")}${url}`;
  }
  if (url.startsWith("/")) {
    const base = import.meta.env.BASE_URL || "/";
    const path = `${base.replace(/\/$/, "")}${url}`;
    return `${path}${path.includes("?") ? "&" : "?"}v=20261205b`;
  }
  return url;
}

export function PharmaSpotlight({ variant = "workbench" }: Props) {
  const [tick, setTick] = useState(0);
  const [broken, setBroken] = useState(false);

  useEffect(() => {
    // Stay in sync when Super Admin toggles spotlight while desktop stays open.
    const unsub = subscribeOrgPublic(() => {
      setBroken(false);
      setTick((n) => n + 1);
    });
    const pull = () => {
      void loadOrgPublic();
    };
    pull();
    // 2s while visible — admin checkbox must hide the ad without restarting Electron.
    const timer = window.setInterval(pull, 2000);
    const onFocus = () => pull();
    const onVis = () => {
      if (document.visibilityState === "visible") pull();
    };
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onVis);
    return () => {
      unsub();
      window.clearInterval(timer);
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, []);

  void tick;
  const sponsor = getOrgPublicCached().sponsor;

  if (!sponsor.enabled) return null;
  // Image is the product — require it for workbench marketing placement.
  if (!sponsor.imageUrl && !sponsor.title) return null;
  if (variant === "workbench" && !sponsor.imageUrl) return null;

  const src = !broken ? resolveSrc(sponsor.imageUrl) : "";
  if (variant === "workbench" && !src) return null;

  const className = [
    "pharma-spotlight",
    variant === "login" ? "pharma-spotlight-login" : "pharma-spotlight-workbench",
    sponsor.linkUrl ? "is-link" : "",
  ]
    .filter(Boolean)
    .join(" ");

  const body = (
    <>
      {src ? (
        <div className="pharma-spotlight-media">
          <img
            className="pharma-spotlight-img"
            src={src}
            alt={sponsor.title || "Partner product"}
            loading="eager"
            decoding="async"
            onError={() => setBroken(true)}
          />
        </div>
      ) : null}
      <div className="pharma-spotlight-copy">
        <span className="pharma-spotlight-eyebrow">{sponsor.eyebrow || "Partner product"}</span>
        {sponsor.title ? <strong>{sponsor.title}</strong> : null}
        {sponsor.caption ? <span className="pharma-spotlight-caption">{sponsor.caption}</span> : null}
        {variant === "workbench" ? (
          <span className="pharma-spotlight-note">Screen branding only · not printed on the pad</span>
        ) : null}
      </div>
    </>
  );

  if (sponsor.linkUrl) {
    return (
      <button
        type="button"
        className={className}
        onClick={() => void openExternal(sponsor.linkUrl)}
        aria-label={sponsor.title || "Partner product"}
      >
        {body}
      </button>
    );
  }

  return (
    <aside className={className} aria-label="Partner product branding">
      {body}
    </aside>
  );
}
