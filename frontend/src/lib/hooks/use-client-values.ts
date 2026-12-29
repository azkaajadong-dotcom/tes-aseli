"use client";

import { useSyncExternalStore } from "react";

/* ------------------------------------------------------------------ */
/* useMounted — false during SSR/prerender + hydration, true afterwards */
/* ------------------------------------------------------------------ */

const noopSubscribe = () => () => {};

export function useMounted() {
  return useSyncExternalStore(
    noopSubscribe,
    () => true,
    () => false,
  );
}

/* ------------------------------------------------------------------ */
/* useNow — a shared clock (ms) that is null on the server.             */
/* Never call Date.now() in render; use this hook instead.              */
/* ------------------------------------------------------------------ */

let nowValue = 0;
const nowListeners = new Set<() => void>();
let nowTimer: ReturnType<typeof setInterval> | undefined;

function subscribeNow(listener: () => void) {
  nowListeners.add(listener);
  if (!nowTimer) {
    nowValue = Date.now();
    nowTimer = setInterval(() => {
      nowValue = Date.now();
      for (const l of nowListeners) l();
    }, 30_000);
  }
  return () => {
    nowListeners.delete(listener);
    if (nowListeners.size === 0 && nowTimer) {
      clearInterval(nowTimer);
      nowTimer = undefined;
    }
  };
}

function getNow() {
  if (!nowValue) nowValue = Date.now();
  return nowValue;
}

export function useNow(): number | null {
  return useSyncExternalStore(subscribeNow, getNow, () => null);
}

/* ------------------------------------------------------------------ */
/* useMediaQuery                                                       */
/* ------------------------------------------------------------------ */

export function useMediaQuery(query: string, serverFallback = false) {
  return useSyncExternalStore(
    (listener) => {
      const mql = window.matchMedia(query);
      mql.addEventListener("change", listener);
      return () => mql.removeEventListener("change", listener);
    },
    () => window.matchMedia(query).matches,
    () => serverFallback,
  );
}

/** Tailwind breakpoints as hooks. */
export const useIsDesktop = () => useMediaQuery("(min-width: 1024px)");
export const useIsWide = () => useMediaQuery("(min-width: 1280px)");
export const usePrefersReducedMotion = () => useMediaQuery("(prefers-reduced-motion: reduce)");
