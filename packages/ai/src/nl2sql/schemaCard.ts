/**
 * The only database surface the question-answering model sees (ADR-006). Column descriptions are
 * written for the model; the views are the same ones sg_readonly may read.
 */
export const ALLOWED_RELATIONS = [
  "v_files",
  "v_people",
  "v_file_people",
  "v_file_links",
  "v_flags",
] as const;

export const SCHEMA_CARD = `PostgreSQL views (read-only). Use ONLY these views and columns.

v_files — one row per parsed file
  file_id bigint, file_name text (e.g. '000123.pdf'), ext text (lower-case: pdf, doc, xls, ppt, html, txt, jpg...),
  file_type text (upper-case ExifTool type: PDF, DOC, XLS, PPT, HTML, TXT, JPEG, GIF...), size_bytes bigint, sha256 text,
  title text, author text (raw author value), last_modified_by text, company text (organization),
  software text (normalized authoring software, lower-case, e.g. 'microsoft word 10', 'acrobat distiller 6'),
  producer text, camera_make text, camera_model text, page_count int, revision int,
  created_at timestamptz, modified_at timestamptz (from embedded metadata; may be null),
  category text (one of: report, form, dataset, presentation, image, other)

v_people — one row per distinct person value found in author / last-editor fields
  person_id bigint, name text (display spelling), normalized_name text (lower-case, 'first last'),
  is_generic boolean (placeholder or organization such as 'Administrator'), file_count int,
  identity_id bigint (variants of the same person share an identity_id), identity_name text

v_file_people — which person value is linked to which file
  file_id bigint, person_id bigint, role text ('authored_by' or 'last_modified_by'), generic boolean

v_file_links — direct file-to-file links
  file_a bigint, file_b bigint, link_type text ('duplicate_of' = identical content, 'created_near' = created within 10 minutes on the same device/software), evidence jsonb

v_flags — metadata consistency flags
  file_id bigint, flag text ('modified_before_created', 'date_after_collection', 'created_before_software_release'), detail jsonb`;

export const SQL_RULES = `Rules:
- Return exactly one SELECT statement (CTEs allowed). Never modify data.
- Use only the views above. No other tables, schemas or system catalogs.
- For a person, match by identity: join v_people on identity_id so name variants are included, and match names case-insensitively with ILIKE.
- Text matching on software, titles and names should be case-insensitive (ILIKE '%...%').
- Return the records an analyst would want to see (e.g. file_id, file_name, title, author, created_at), not only counts, unless the question asks for a number.
- Use extract(year from created_at) for years. Use count(*) for "how many".`;

export const FEW_SHOT: { q: string; sql: string }[] = [
  {
    q: "How many PowerPoint files are there?",
    sql: "SELECT count(*) AS n FROM v_files WHERE file_type = 'PPT'",
  },
  {
    q: "Which files were written by Jane Doe or her name variants?",
    sql: "SELECT f.file_id, f.file_name, f.title, f.author, f.created_at FROM v_files f JOIN v_file_people fp ON fp.file_id = f.file_id JOIN v_people p ON p.person_id = fp.person_id WHERE p.identity_id IN (SELECT identity_id FROM v_people WHERE name ILIKE '%jane%doe%' OR normalized_name ILIKE '%jane doe%') ORDER BY f.created_at",
  },
  {
    q: "List the software used to make PDFs in 2003, most common first.",
    sql: "SELECT software, count(*) AS files FROM v_files WHERE file_type = 'PDF' AND extract(year FROM created_at) = 2003 AND software IS NOT NULL GROUP BY software ORDER BY files DESC",
  },
  {
    q: "Show files that are exact duplicates of another file.",
    sql: "SELECT l.file_a, a.file_name AS file_a_name, l.file_b, b.file_name AS file_b_name FROM v_file_links l JOIN v_files a ON a.file_id = l.file_a JOIN v_files b ON b.file_id = l.file_b WHERE l.link_type = 'duplicate_of'",
  },
  {
    q: "Which people have the most files?",
    sql: "SELECT name, file_count FROM v_people WHERE NOT is_generic ORDER BY file_count DESC LIMIT 10",
  },
  {
    q: "Which files have a modification date before their creation date?",
    sql: "SELECT f.file_id, f.file_name, f.created_at, f.modified_at FROM v_flags g JOIN v_files f ON f.file_id = g.file_id WHERE g.flag = 'modified_before_created'",
  },
  {
    q: "What presentations did the EPA produce?",
    sql: "SELECT file_id, file_name, title, company, created_at FROM v_files WHERE category = 'presentation' AND (company ILIKE '%EPA%' OR company ILIKE '%environmental protection%')",
  },
  {
    q: "Which photos were taken with a Canon camera?",
    sql: "SELECT file_id, file_name, camera_make, camera_model, created_at FROM v_files WHERE camera_make ILIKE '%canon%'",
  },
];
