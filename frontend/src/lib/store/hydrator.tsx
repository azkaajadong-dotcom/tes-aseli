"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { BOARD_STORAGE_KEY, PREFERENCES_STORAGE_KEY, useAppStore } from "./store";
import { UNAUTHENTICATED_EVENT } from "@/lib/api/client";
import { DEFAULT_PREFERENCES } from "./core";
import type { Preferences } from "./types";

/**
 * Session bootstrapper + local UI preferences persistence.
 *
 * - Verifies the session with the backend (GET /api/auth/me through the BFF).
 * - Loads/saves ONLY UI preferences (sidebar, assistant panel, notification
 *   toggles) and the reference board layout on this device. Business data is
 *   never persisted; old `karsavena:v1` business data is left untouched.
 * - Returns to sign-in when an authenticated API call answers 401.
 */
export function StoreHydrator() {
  const router = useRouter();

  useEffect(() => {
    // 1. UI preferences from localStorage (safe, device-only).
    try {
      const raw = window.localStorage.getItem(PREFERENCES_STORAGE_KEY);
      const boardRaw = window.localStorage.getItem(BOARD_STORAGE_KEY);
      const prefs = raw ? (JSON.parse(raw) as Partial<Preferences>) : {};
      const board = boardRaw ? (JSON.parse(boardRaw) as Record<string, Record<string, { x: number; y: number; cluster?: string }>>) : undefined;
      useAppStore.getState().loadLocalPreferences(prefs, board);
    } catch {
      useAppStore.getState().loadLocalPreferences({});
    }

    // 2. Persist UI preferences + board layout whenever they change.
    const unsubPersist = useAppStore.subscribe((state, prev) => {
      if (state.preferences !== prev.preferences) {
        try {
          window.localStorage.setItem(PREFERENCES_STORAGE_KEY, JSON.stringify(state.preferences));
        } catch {
          /* storage unavailable — preferences stay in memory */
        }
      }
      if (state.boardLayout !== prev.boardLayout) {
        try {
          window.localStorage.setItem(BOARD_STORAGE_KEY, JSON.stringify(state.boardLayout));
        } catch {
          /* ignore */
        }
      }
    });

    // 3. Verify the session through the backend.
    void useAppStore.getState().bootstrap();

    // 4. Any authenticated request that returns 401 sends the user to sign-in.
    const onUnauthenticated = () => {
      const state = useAppStore.getState();
      if (!state.session) return;
      state.signOut().catch(() => undefined);
      const next = `${window.location.pathname}${window.location.search}`;
      router.replace(`/sign-in?next=${encodeURIComponent(next)}`);
    };
    window.addEventListener(UNAUTHENTICATED_EVENT, onUnauthenticated);

    return () => {
      unsubPersist();
      window.removeEventListener(UNAUTHENTICATED_EVENT, onUnauthenticated);
    };
  }, [router]);

  return null;
}

export { DEFAULT_PREFERENCES };
