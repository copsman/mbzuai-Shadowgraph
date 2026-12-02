/** The metadata fields an operator can correct in the investigation wizards (step 2, "Clues"). */
export interface EditableMeta {
  title: string;
  author: string;
  last_modified_by: string;
  company: string;
  software: string;
  created_at: string;
}

const text = (v: unknown) => (typeof v === "string" ? v.trim() : "");

/**
 * A file's own values for the clue fields, in the form the fields use (dates as "YYYY-MM-DD HH:MM", UTC). The
 * wizards show them next to each field, because an empty field means "use the file's value" and operators could
 * not see what that value was (#66).
 */
export function cluesFromFile(f: {
  title?: string | null;
  author?: string | null;
  last_modified_by?: string | null;
  company?: string | null;
  software?: string | null;
  created_at?: string | null;
}): EditableMeta {
  return {
    title: text(f.title),
    author: text(f.author),
    last_modified_by: text(f.last_modified_by),
    company: text(f.company),
    software: text(f.software),
    created_at: f.created_at ? f.created_at.slice(0, 16).replace("T", " ") : "",
  };
}
