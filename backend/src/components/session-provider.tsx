"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { usePathname, useRouter } from "next/navigation";
import { apiFetch, ApiError } from "@/lib/ui/api";

export interface SessionUser {
  id: string;
  email: string | null;
  emailConfirmed: boolean;
  createdAt: string;
}

export interface SessionProfile {
  id: string;
  displayName: string;
  avatarUrl: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface SessionState {
  user: SessionUser | null;
  profile: SessionProfile | null;
  loading: boolean;
  refresh: () => Promise<void>;
  logout: () => Promise<void>;
  setProfile: (profile: SessionProfile) => void;
}

const SessionContext = createContext<SessionState | null>(null);

export function SessionProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<SessionUser | null>(null);
  const [profile, setProfileState] = useState<SessionProfile | null>(null);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    try {
      const result = await apiFetch<{ user: SessionUser; profile: SessionProfile | null }>("/api/auth/me");
      setUser(result.data.user);
      setProfileState(result.data.profile);
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        setUser(null);
        setProfileState(null);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    apiFetch<{ user: SessionUser; profile: SessionProfile | null }>("/api/auth/me")
      .then((result) => {
        if (cancelled) return;
        setUser(result.data.user);
        setProfileState(result.data.profile);
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        if (error instanceof ApiError && error.status === 401) {
          setUser(null);
          setProfileState(null);
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const logout = useCallback(async () => {
    await apiFetch<null>("/api/auth/logout", { method: "POST" }).catch(() => undefined);
    setUser(null);
    setProfileState(null);
  }, []);

  const setProfile = useCallback((next: SessionProfile) => setProfileState(next), []);

  const value = useMemo<SessionState>(
    () => ({ user, profile, loading, refresh, logout, setProfile }),
    [user, profile, loading, refresh, logout, setProfile],
  );

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession(): SessionState {
  const ctx = useContext(SessionContext);
  if (!ctx) throw new Error("useSession must be used inside SessionProvider");
  return ctx;
}

/**
 * Redirects to /login when there is no authenticated session.
 * Renders a loading state while the session is being resolved.
 */
export function RequireAuth({ children }: { children: ReactNode }) {
  const { user, loading } = useSession();
  const router = useRouter();
  const pathname = usePathname();

  useEffect(() => {
    if (!loading && !user) {
      router.replace(`/login?next=${encodeURIComponent(pathname ?? "/projects")}`);
    }
  }, [loading, user, router, pathname]);

  if (loading || !user) {
    return (
      <div className="flex min-h-screen items-center justify-center p-8 text-sm text-neutral-500">
        Checking your session…
      </div>
    );
  }
  return <>{children}</>;
}
