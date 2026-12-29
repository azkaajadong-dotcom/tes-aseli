"use client";

import { useCallback, useEffect, useState } from "react";
import { errorMessage } from "@/lib/ui/api";

export interface QueryState<T> {
  data: T | null;
  loading: boolean;
  error: string | null;
  reload: () => void;
  setData: (data: T | null) => void;
}

/**
 * Fetch-on-mount data loader for client components.
 *
 * The effect starts the request and only sets state inside the promise
 * callbacks (never synchronously in the effect body). `fetcher` must be
 * stable (wrap it in `useCallback` in the component). `reload()` refetches
 * after mutations; stale responses are ignored.
 */
export function useApiQuery<T>(fetcher: () => Promise<T>): QueryState<T> {
  const [data, setData] = useState<T | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    let cancelled = false;
    fetcher()
      .then((result) => {
        if (cancelled) return;
        setData(result);
        setError(null);
        setLoading(false);
      })
      .catch((err) => {
        if (cancelled) return;
        setError(errorMessage(err));
        setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [fetcher, tick]);

  const reload = useCallback(() => {
    setLoading(true);
    setTick((t) => t + 1);
  }, []);

  return { data, loading, error, reload, setData };
}
