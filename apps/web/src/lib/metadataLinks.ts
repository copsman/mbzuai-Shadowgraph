import { normalizeName } from "@sg/core";

/** Where a graph item opens: the same pages the file page's Connections link to. */
export function hubHref(type: string, id: number): string {
  if (type === "file") return `/files/${id}`;
  if (type === "person") return `/people/person-${id}`;
  return `/hubs/${type}/${id}`;
}

interface Connection {
  rule: string;
  direction: string;
  other_type: string;
  other_id: number;
}

/**
 * Links for the values in a file's Metadata block, so a name that looks like a link is one (#62): author, last
 * editor, software and camera open the person, software or camera page that the file's links point to. When the
 * last editor is the author under another spelling, the link pipeline stores no separate edge, so the editor links
 * to the author's page.
 */
/** The metadata values that can become links. */
interface LinkableFields {
  author?: string | null;
  last_modified_by?: string | null;
  camera_make?: string | null;
  camera_model?: string | null;
}

export function metadataLinks(
  file: LinkableFields,
  connections: Connection[],
): Partial<Record<string, string>> {
  const out: Partial<Record<string, string>> = {};
  const edge = (rule: string) => connections.find((c) => c.direction === "out" && c.rule === rule);
  const author = edge("authored_by");
  if (author) out.author = hubHref(author.other_type, author.other_id);
  const editor = edge("last_modified_by");
  if (editor) out.last_modified_by = hubHref(editor.other_type, editor.other_id);
  else if (
    author &&
    file.last_modified_by &&
    normalizeName(file.last_modified_by)?.norm === normalizeName(file.author)?.norm
  )
    out.last_modified_by = out.author;
  const software = edge("created_with");
  if (software) out.software = hubHref(software.other_type, software.other_id);
  const camera = edge("captured_with");
  if (camera)
    out[file.camera_model ? "camera_model" : "camera_make"] = hubHref(
      camera.other_type,
      camera.other_id,
    );
  return out;
}
