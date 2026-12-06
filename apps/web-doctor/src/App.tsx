import type { ReactNode } from "react";
import { useEffect } from "react";
import { Navigate, Route, Routes } from "react-router-dom";
import { AppShell } from "./components/AppShell";
import { AuthProvider, useAuth } from "./lib/auth";
import { loadOrgPublic } from "./lib/orgControls";
import { ToastProvider } from "./lib/toast";
import { LibraryPage } from "./pages/LibraryPage";
import { LoginPage } from "./pages/LoginPage";
import { PatientsPage } from "./pages/PatientsPage";
import { QueuePage } from "./pages/QueuePage";
import { StarterPage } from "./pages/StarterPage";
import { WorkbenchPage } from "./pages/WorkbenchPage";

/** Client kickoff demo: medicines + Rx draft only (no auth / shell). */
const STARTER_ONLY =
  String(import.meta.env.VITE_STARTER || "").toLowerCase() === "1" ||
  String(import.meta.env.VITE_STARTER || "").toLowerCase() === "true";

function RequireAuth({ children }: { children: ReactNode }) {
  const { session, loading } = useAuth();
  if (loading) {
    return (
      <div className="login-panel">
        <p className="muted">Restoring session…</p>
      </div>
    );
  }
  if (!session) return <Navigate to="/login" replace />;
  return children;
}

export default function App() {
  useEffect(() => {
    if (!STARTER_ONLY) void loadOrgPublic();
  }, []);

  if (STARTER_ONLY) {
    return (
      <Routes>
        <Route path="/starter" element={<StarterPage />} />
        <Route path="*" element={<StarterPage />} />
      </Routes>
    );
  }

  return (
    <ToastProvider>
      <AuthProvider>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/starter" element={<StarterPage />} />
          <Route
            element={
              <RequireAuth>
                <AppShell />
              </RequireAuth>
            }
          >
            <Route path="/workbench" element={<WorkbenchPage />} />
            <Route path="/patients" element={<PatientsPage />} />
            <Route path="/queue" element={<QueuePage />} />
            <Route path="/library" element={<LibraryPage />} />
          </Route>
          <Route path="*" element={<Navigate to="/workbench" replace />} />
        </Routes>
      </AuthProvider>
    </ToastProvider>
  );
}
