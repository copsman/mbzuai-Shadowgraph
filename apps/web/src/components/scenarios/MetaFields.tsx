"use client";

import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

import type { EditableMeta } from "@/lib/clues";

export type { EditableMeta };

const FIELDS: [keyof EditableMeta, string, string][] = [
  ["title", "Title", "e.g. Budget plan 2005"],
  ["author", "Author", "e.g. Smith, John"],
  ["last_modified_by", "Last edited by", "e.g. jdoe"],
  ["company", "Organization", "e.g. EPA"],
  ["software", "Software", "e.g. Microsoft Word 10"],
  ["created_at", "Created (date and time, UTC)", "e.g. 2004-03-01 10:00"],
];

/**
 * The metadata used for the search: read from the file, and correctable by the operator. With `own` (a collection
 * file's values), each field says what an empty field stands for, as visible text tied to the input (#66).
 */
export function MetaFields({
  value,
  onChange,
  own = null,
  fields,
}: {
  value: EditableMeta;
  onChange: (v: EditableMeta) => void;
  own?: EditableMeta | null;
  /** the fields to show (default: all) */
  fields?: (keyof EditableMeta)[];
}) {
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      {FIELDS.filter(([k]) => !fields || fields.includes(k)).map(([k, label, ph]) => (
        <div key={k} className="grid gap-1.5">
          <Label htmlFor={`meta-${k}`}>{label}</Label>
          <Input
            id={`meta-${k}`}
            value={value[k]}
            placeholder={own?.[k] ? "Same as the file" : ph}
            onChange={(e) => onChange({ ...value, [k]: e.target.value })}
            autoComplete="off"
            aria-describedby={own ? `meta-${k}-own` : undefined}
          />
          {own ? (
            <p id={`meta-${k}-own`} className="text-xs break-words text-muted-foreground">
              {own[k] ? (
                <>
                  In the file: <span className="text-foreground">{own[k]}</span>
                </>
              ) : (
                "Not recorded in the file."
              )}
            </p>
          ) : null}
        </div>
      ))}
    </div>
  );
}

export const emptyMeta = (): EditableMeta => ({
  title: "",
  author: "",
  last_modified_by: "",
  company: "",
  software: "",
  created_at: "",
});

/** Operator-entered date text → ISO (or undefined when empty/invalid). */
export function toIsoDate(s: string): string | undefined {
  const t = s.trim();
  if (!t) return undefined;
  const d = new Date(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}/.test(t) ? `${t.replace(" ", "T")}Z` : t);
  return Number.isNaN(d.getTime()) ? undefined : d.toISOString();
}
