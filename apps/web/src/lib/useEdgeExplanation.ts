"use client";

import { useCallback, useState } from "react";

export const EXPLAIN_FAILED = "The explanation could not be loaded. Try again.";

/**
 * "Explain in plain English" for one edge (US-3). `explain` resolves to the edge with its explanation, or to null
 * after setting `error`; `busy` always ends, also when the request fails (the button used to stay on
 * "Explaining…" for good).
 */
export function useEdgeExplanation<T extends { explanation: string | null }>() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const explain = useCallback(async (edgeId: number): Promise<T | null> => {
    setBusy(true);
    setError(null);
    try {
      const r = await fetch(`/api/edges/${edgeId}?explain=1`);
      const body = (await r.json().catch(() => null)) as (T & { error?: string }) | null;
      if (!r.ok || !body || body.error || !body.explanation) {
        setError(EXPLAIN_FAILED);
        return null;
      }
      return body;
    } catch {
      setError(EXPLAIN_FAILED);
      return null;
    } finally {
      setBusy(false);
    }
  }, []);
  const clearError = useCallback(() => setError(null), []);
  return { busy, error, explain, clearError };
}
