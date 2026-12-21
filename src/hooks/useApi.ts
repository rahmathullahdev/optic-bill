import { useState, useEffect, useCallback, useRef } from "react";
import { fetchClient, ApiError, requestKey, rememberResponse, rememberedResponse } from "@/lib/api-client";
import { useServedFresh, type Served } from "@/lib/served";
import { isServerRendered } from "@/lib/ssr-routes";

interface UseFetchOptions<T> {
  onSuccess?: (data: T) => void;
  onError?: (error: Error) => void;
  enabled?: boolean;
  /**
   * Show what this request returned last time at once, and replace it when the
   * fresh answer arrives. For lists and summaries only: never for a record that
   * fills an edit form, which must start from the current values.
   */
  instant?: boolean;
  /**
   * The answer the server already loaded for this endpoint while rendering the page (lib/server/api serverGet).
   * Shown from the first render. Not asked for again on load when lib/served trustServed() says it can stand;
   * otherwise (a router-cache copy, another user or branch) it is refreshed at once. refetch() and a change of endpoint always ask.
   * null or undefined (no session on the server, or the route refused) means: load it in the browser as before.
   */
  served?: Served<T> | null;
}

export function useFetch<T>(endpoint: string, options: UseFetchOptions<T> = {}) {
  const { enabled = true, onSuccess, onError, instant = false, served } = options;
  const fromServer = served?.data ?? null;
  // With `instant`, coming back to a page shows what it showed last time; the fresh answer replaces it when it arrives.
  // What the server rendered comes first, so the browser's first render matches the server's HTML.
  // Not on a page rendered on the server: its first render in the browser must match the server's HTML.
  const [remembered] = useState<T | null>(() =>
    fromServer ?? (instant && enabled && typeof window !== "undefined" && !isServerRendered(window.location.pathname) ? rememberedResponse<T>(requestKey(endpoint)) : null)
  );
  const [data, setData] = useState<T | null>(remembered);
  const dataRef = useRef<T | null>(remembered);
  const [isLoading, setIsLoading] = useState<boolean>(enabled && !remembered);
  // The endpoint the server has just answered: the first automatic load of it is skipped.
  const firstSight = useServedFresh(served);
  const servedRef = useRef<string | null>(served ? endpoint : null);
  const [isFetching, setIsFetching] = useState<boolean>(enabled && !fromServer);
  useEffect(() => {
    // The server's answer counts as the last one seen, for the next visit's instant display.
    if (servedRef.current && instant && dataRef.current) rememberResponse(requestKey(servedRef.current), dataRef.current);
    // Once, for what the first render showed.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const [error, setError] = useState<Error | null>(null);

  // Store latest callbacks in refs to prevent infinite re-renders
  // when users pass inline functions as options
  const onSuccessRef = useRef(onSuccess);
  const onErrorRef = useRef(onError);

  useEffect(() => {
    onSuccessRef.current = onSuccess;
    onErrorRef.current = onError;
  }, [onSuccess, onError]);

  const fetchData = useCallback(async (abortController?: AbortController, fresh = false) => {
    await Promise.resolve(); // yield before any setState (React Compiler requirement)
    setIsFetching(true);
    if (!dataRef.current) {
      setIsLoading(true);
    }
    setError(null);
    try {
      const result = await fetchClient<T>(endpoint, {
        signal: abortController?.signal,
        // refetch() asks the server again instead of using the cached list.
        useCache: !fresh,
      });
      if (abortController?.signal.aborted) return;
      setData(result);
      dataRef.current = result;
      if (instant) rememberResponse(requestKey(endpoint), result);
      onSuccessRef.current?.(result);
      setIsLoading(false);
      setIsFetching(false);
    } catch (err: unknown) {
      const error = err as Error;
      if (error.name === "AbortError" || abortController?.signal.aborted) return;
      setError(error);
      onErrorRef.current?.(error);
      setIsLoading(false);
      setIsFetching(false);
    }
  }, [endpoint, instant]);

  useEffect(() => {
    if (!enabled) {
      return;
    }
    if (servedRef.current === endpoint && firstSight) {
      servedRef.current = null;
      // Callers that act on the data (fill other state from it) get the server's answer like a fetched one.
      if (dataRef.current) onSuccessRef.current?.(dataRef.current);
      return;
    }
    servedRef.current = null;
    const abortController = new AbortController();
    Promise.resolve().then(() => {
      if (!abortController.signal.aborted) {
        void fetchData(abortController);
      }
    });

    return () => {
      abortController.abort();
    };
    // endpoint is read through fetchData, which changes with it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fetchData, enabled]);

  return { data, isLoading, isFetching, error, refetch: () => fetchData(undefined, true) };
}

/**
 * For a page that loads through a service call rather than useFetch. Shows what the same `key` showed last time at
 * once (kept between visits, lib/browser-store) and replaces it when `load` answers; kept per person and branch.
 * `load` runs again whenever `key` changes, and the rows shown stay until the new ones arrive. For lists and
 * summaries only, never for a record that fills an edit form.
 */
export function useInstantLoad<T>(key: string, load: () => Promise<T>, options: { enabled?: boolean } = {}) {
  const { enabled = true } = options;
  const storeKey = requestKey(`instant:${key}`);
  const [state, setState] = useState<{ data: T | null; error: Error | null; isLoading: boolean; isFetching: boolean }>(() => {
    const kept = enabled && typeof window !== "undefined" ? rememberedResponse<T>(storeKey) : null;
    return { data: kept, error: null, isLoading: enabled && !kept, isFetching: enabled };
  });
  const [version, setVersion] = useState(0);
  const loadRef = useRef(load);
  useEffect(() => {
    loadRef.current = load;
  }, [load]);

  useEffect(() => {
    if (!enabled) return;
    let alive = true;
    const kept = rememberedResponse<T>(storeKey);
    Promise.resolve().then(() => {
      if (alive) setState((s) => ({ data: s.data ?? kept, error: null, isLoading: !(s.data ?? kept), isFetching: true }));
    });
    loadRef.current()
      .then((data) => {
        if (!alive) return;
        rememberResponse(storeKey, data);
        setState({ data, error: null, isLoading: false, isFetching: false });
      })
      .catch((error: Error) => {
        if (alive) setState((s) => ({ ...s, error, isLoading: false, isFetching: false }));
      });
    return () => { alive = false; };
  }, [storeKey, enabled, version]);

  const reload = useCallback(() => setVersion((v) => v + 1), []);
  return { ...state, reload };
}
