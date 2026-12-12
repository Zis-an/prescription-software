import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import * as api from "../api/client";
import type { DoctorSession } from "../api/types";

interface AuthContextValue {
  session: DoctorSession | null;
  loading: boolean;
  setSession: (s: DoctorSession | null) => void;
  refresh: () => Promise<DoctorSession | null>;
  logout: () => void;
  setChamber: (id: string) => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<DoctorSession | null>(() => api.getSession());
  const [loading, setLoading] = useState(api.isAuthed());

  const refresh = useCallback(async () => {
    if (!api.isAuthed()) {
      setSession(null);
      setLoading(false);
      return null;
    }
    try {
      const next = await api.refreshSession();
      setSession(next);
      return next;
    } catch {
      api.logout();
      setSession(null);
      return null;
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  useEffect(() => {
    const onExpired = () => setSession(null);
    window.addEventListener("cos:auth-expired", onExpired);
    return () => window.removeEventListener("cos:auth-expired", onExpired);
  }, []);

  const logout = useCallback(() => {
    api.logout();
    setSession(null);
  }, []);

  const setChamber = useCallback((id: string) => {
    api.setActiveChamberId(id);
    setSession(api.getSession());
  }, []);

  const value = useMemo(
    () => ({ session, loading, setSession, refresh, logout, setChamber }),
    [session, loading, refresh, logout, setChamber]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth requires AuthProvider");
  return ctx;
}
