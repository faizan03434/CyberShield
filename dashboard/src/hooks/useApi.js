import { useState, useEffect, useCallback, useRef } from 'react';

/**
 * useApi — data-fetching hook.
 * Returns { data, loading, error, refetch }.
 *
 * loading is true only on the FIRST fetch (no data yet).
 * On subsequent refetches, the old data stays visible — no blink.
 */
export function useApi(fetcher, deps = []) {
  const [data, setData]       = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError]     = useState(null);
  const isFirstFetch          = useRef(true);

  // Keep fetcher ref stable so useCallback dep array stays clean.
  const fetcherRef = useRef(fetcher);
  fetcherRef.current = fetcher;

  const run = useCallback(async () => {
    // Only show full loading spinner on first fetch (data is null).
    // On manual refetch, keep existing data visible.
    if (isFirstFetch.current) setLoading(true);
    setError(null);

    try {
      const result = await fetcherRef.current();
      setData(result);
    } catch (e) {
      setError(e.message ?? 'Unknown error');
    } finally {
      setLoading(false);
      isFirstFetch.current = false;
    }
  // deps comes from the caller (e.g. [from] in HourlyTrafficChart).
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);

  useEffect(() => { run(); }, [run]);

  return { data, loading, error, refetch: run };
}
