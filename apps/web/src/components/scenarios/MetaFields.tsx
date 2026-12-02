"use client";

import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export interface EditableMeta {
  title: string;
  author: string;
  last_modified_by: string;
  company: string;
  software: string;
  created_at: string;
}

const FIELDS: [keyof EditableMeta, string, string][] = [
  ["title", "Title", "e.g. Budget plan 2005"],
  ["author", "Author", "e.g. Smith, John"],
  ["last_modified_by", "Last edited by", "e.g. jdoe"],
  ["company", "Organization", "e.g. EPA"],
  ["software", "Software", "e.g. Microsoft Word 10"],
  ["created_at", "Created (date and time, UTC)", "e.g. 2004-03-01 10:00"],
];

/** The metadata used for the search: read from the file, and correctable by the operator. */
export function MetaFields({
  value,
  onChange,
}: {
  value: EditableMeta;
  onChange: (v: EditableMeta) => void;
}) {
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      {FIELDS.map(([k, label, ph]) => (
        <div key={k} className="grid gap-1.5">
          <Label htmlFor={`meta-${k}`}>{label}</Label>
          <Input
            id={`meta-${k}`}
            value={value[k]}
            placeholder={ph}
            onChange={(e) => onChange({ ...value, [k]: e.target.value })}
            autoComplete="off"
          />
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
