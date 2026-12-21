import { useState, useEffect, useCallback, useRef } from "react";
import { fetchClient, ApiError, requestKey, rememberResponse, rememberedResponse } from "@/lib/api-client";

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
}

export function useFetch<T>(endpoint: string, options: UseFetchOptions<T> = {}) {
  const { enabled = true, onSuccess, onError, instant = false } = options;
  // With `instant`, coming back to a page shows what it showed last time; the fresh answer replaces it when it arrives.
  const [remembered] = useState<T | null>(() => (instant && enabled && typeof window !== "undefined" ? rememberedResponse<T>(requestKey(endpoint)) : null));
  const [data, setData] = useState<T | null>(remembered);
  const dataRef = useRef<T | null>(remembered);
  const [isLoading, setIsLoading] = useState<boolean>(enabled && !remembered);
  const [isFetching, setIsFetching] = useState<boolean>(enabled);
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
    const abortController = new AbortController();
    Promise.resolve().then(() => {
      if (!abortController.signal.aborted) {
        void fetchData(abortController);
      }
    });

    return () => {
      abortController.abort();
    };
  }, [fetchData, enabled]);

  return { data, isLoading, isFetching, error, refetch: () => fetchData(undefined, true) };
}
