import { z } from "zod";

/** One extracted file record (output of `sg extract`, input of `sg load`). */
export const FileRecordSchema = z.object({
  source_path: z.string(),
  file_name: z.string(),
  ext: z.string().nullable(),
  file_type: z.string().nullable(),
  mime_type: z.string().nullable(),
  size_bytes: z.number().int().nonnegative(),
  sha256: z.string().regex(/^[0-9a-f]{64}$/),
  title: z.string().nullable(),
  subject: z.string().nullable(),
  author: z.string().nullable(),
  last_modified_by: z.string().nullable(),
  company: z.string().nullable(),
  creator_tool: z.string().nullable(),
  producer: z.string().nullable(),
  software: z.string().nullable(),
  camera_make: z.string().nullable(),
  camera_model: z.string().nullable(),
  page_count: z.number().int().nullable(),
  revision: z.number().int().nullable(),
  word_count: z.number().int().nullable(),
  created_at: z.string().nullable(),
  modified_at: z.string().nullable(),
  extract_ok: z.boolean(),
  extract_error: z.string().nullable(),
  raw: z.record(z.string(), z.unknown()),
});
export type FileRecord = z.infer<typeof FileRecordSchema>;

export const CATEGORIES = ["report", "form", "dataset", "presentation", "image", "other"] as const;
export type Category = (typeof CATEGORIES)[number];

export type NodeType = "file" | "person" | "software" | "device" | "identity";

/** A value that is stored as JSON (a jsonb column). `undefined` object values are left out, as JSON.stringify does. */
export type JsonValue =
  | string
  | number
  | boolean
  | null
  | readonly JsonValue[]
  | { readonly [key: string]: JsonValue | undefined };
export type JsonObject = { readonly [key: string]: JsonValue | undefined };

// A type alias (not an interface) so that evidence is a JsonValue.
export type EvidenceField = {
  file_id?: number;
  field: string;
  value: string;
};

export interface EdgeDraft {
  src_type: NodeType;
  src_key: string;
  dst_type: NodeType;
  dst_key: string;
  rule: LinkRule;
  generic: boolean;
  evidence: { fields: EvidenceField[]; detail?: JsonObject };
  score?: number;
}

export type LinkRule =
  | "authored_by"
  | "last_modified_by"
  | "created_with"
  | "captured_with"
  | "duplicate_of"
  | "created_near";
