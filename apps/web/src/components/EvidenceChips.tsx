import { cn } from "@/lib/utils";

export interface EvidenceField {
  field: string;
  value: unknown;
  file_id?: number;
}

/** Normalises edge evidence ({fields:[…]} or a bare list) into displayable field/value pairs. */
export function evidenceFields(evidence: unknown): EvidenceField[] {
  const list = Array.isArray(evidence)
    ? evidence
    : evidence &&
        typeof evidence === "object" &&
        Array.isArray((evidence as { fields?: unknown }).fields)
      ? (evidence as { fields: unknown[] }).fields
      : [];
  return list
    .filter((x): x is EvidenceField => !!x && typeof x === "object" && "field" in x)
    .map((x) => ({ field: String(x.field), value: x.value, file_id: x.file_id }));
}

const show = (v: unknown) =>
  v === null || v === undefined ? "—" : typeof v === "object" ? JSON.stringify(v) : String(v);

/** "Why is this linked?" — the metadata fields behind a link, as `field = value` chips. */
export function EvidenceChips({
  evidence,
  max = 6,
  className,
}: {
  evidence: unknown;
  max?: number;
  className?: string;
}) {
  const fields = evidenceFields(evidence);
  if (!fields.length)
    return <span className="text-xs text-muted-foreground">no stored evidence</span>;
  const shown = fields.slice(0, max);
  return (
    <ul className={cn("flex flex-wrap gap-1.5", className)} aria-label="Evidence">
      {shown.map((f, i) => (
        <li
          key={`${f.field}-${i}`}
          className="inline-flex max-w-full items-center gap-1 rounded-md border bg-muted/60 px-1.5 py-0.5 font-mono text-[11px] leading-4"
        >
          <span className="text-muted-foreground">{f.field}</span>
          <span aria-hidden className="text-muted-foreground">
            =
          </span>
          <span className="truncate font-medium">{show(f.value)}</span>
        </li>
      ))}
      {fields.length > max ? (
        <li className="text-[11px] text-muted-foreground">+{fields.length - max} more</li>
      ) : null}
    </ul>
  );
}
