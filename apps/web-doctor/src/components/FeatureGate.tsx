import { useEffect, useState, type ReactNode } from "react";
import { useT } from "../lib/i18n";
import { getOrgPublicCached, getOrgPublicVersion, subscribeOrgPublic, type OrgPublic } from "../lib/orgControls";

/** Shows a locked message when Super Admin has turned this feature off. */
export function FeatureGate({ feature, children }: { feature: keyof OrgPublic["features"]; children: ReactNode }) {
  const tr = useT();
  const [, setVersion] = useState(getOrgPublicVersion);
  useEffect(() => subscribeOrgPublic(() => setVersion(getOrgPublicVersion())), []);
  const org = getOrgPublicCached();
  if (!org.tourMode && org.features[feature] === false) {
    return <p className="muted" role="status">{tr("featureLocked")}</p>;
  }
  return children;
}
