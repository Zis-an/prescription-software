import { NavLink, Outlet } from "react-router-dom";
import { useEffect, useState } from "react";
import { useAuth } from "../lib/auth";
import { probeHealth } from "../api/client";
import { isDesktop, reportSyncStatus } from "../lib/desktop";

export function AppShell() {
  const { session, logout, setChamber } = useAuth();
  const [online, setOnline] = useState(true);

  useEffect(() => {
    let alive = true;
    const tick = async () => {
      const ok = await probeHealth();
      if (!alive) return;
      setOnline(ok);
      await reportSyncStatus({
        state: ok ? "online" : "offline",
        pendingOps: 0,
        lastSyncedAt: ok ? new Date().toISOString() : null,
        message: ok ? "API reachable" : "API unreachable",
      });
    };
    void tick();
    const id = window.setInterval(tick, 8000);
    return () => {
      alive = false;
      window.clearInterval(id);
    };
  }, []);

  if (!session) return null;

  return (
    <div className="app-shell">
      <header className="app-header">
        <div className="brand">
          <div className="brand-mark">
            <img src={`${import.meta.env.BASE_URL}logo.svg`} alt="" width={32} height={32} />
          </div>
          <div className="brand-text">
            <strong>Clinical OS</strong>
            <span>{isDesktop() ? "Desktop · React" : "Doctor · React"}</span>
          </div>
        </div>
        <nav className="app-nav">
          <NavLink to="/workbench" className={({ isActive }) => (isActive ? "active" : "")}>
            Workbench
          </NavLink>
          <NavLink to="/patients" className={({ isActive }) => (isActive ? "active" : "")}>
            Patients
          </NavLink>
          <NavLink to="/queue" className={({ isActive }) => (isActive ? "active" : "")}>
            Queue
          </NavLink>
        </nav>
        <div className="header-spacer" />
        <div className="header-meta">
          <span className={`sync-chip ${online ? "online" : "offline"}`}>
            {online ? "Online" : "Offline"}
          </span>
          {session.chambers.length > 0 && (
            <select
              aria-label="Active chamber"
              value={session.activeChamberId || ""}
              onChange={(e) => setChamber(e.target.value)}
            >
              {session.chambers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          )}
          <span>
            {session.doctor.name} · {session.doctor.bmdc}
          </span>
          <button className="btn btn-secondary" type="button" onClick={logout}>
            Sign out
          </button>
        </div>
      </header>
      <main className="app-main">
        <Outlet />
      </main>
    </div>
  );
}
