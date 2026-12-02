"use client";

import { useEffect, useState } from "react";
import type { EditableMeta } from "@/lib/clues";
import type { Picked } from "./FilePicker";

/** The picked collection file's own clue values (null for a dropped or described file, or while loading). */
export function useFileClues(picked: Picked | null): EditableMeta | null {
  const [own, setOwn] = useState<EditableMeta | null>(null);
  const id = picked?.kind === "collection" ? picked.file_id : null;
  useEffect(() => {
    setOwn(null);
    if (!id) return;
    const ctrl = new AbortController();
    fetch(`/api/scenarios/clues?file=${id}`, { signal: ctrl.signal })
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => j && setOwn(j as EditableMeta))
      .catch(() => {});
    return () => ctrl.abort();
  }, [id]);
  return own;
}
