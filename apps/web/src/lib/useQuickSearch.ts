"use client";

import { useEffect, useState } from "react";

export interface QuickResult {
  files: { id: number; file_name: string; title: string | null; file_type?: string | null }[];
  people: { id: number; display_name: string; file_count: number }[];
}
const EMPTY: QuickResult = { files: [], people: [] };

/** Files and people matching `q` from /api/search, debounced; nothing until two letters are typed. */
export function useQuickSearch(q: string, limit?: number): QuickResult {
  const [res, setRes] = useState<QuickResult>(EMPTY);
  useEffect(() => {
    const term = q.trim();
    if (term.length < 2) {
      setRes(EMPTY);
      return;
    }
    const ctrl = new AbortController();
    const t = setTimeout(() => {
      fetch(`/api/search?q=${encodeURIComponent(term)}${limit ? `&limit=${limit}` : ""}`, {
        signal: ctrl.signal,
      })
        .then((r) => (r.ok ? r.json() : null))
        .then((j) => j && setRes(j as QuickResult))
        .catch(() => {});
    }, 180);
    return () => {
      clearTimeout(t);
      ctrl.abort();
    };
  }, [q, limit]);
  return res;
}
