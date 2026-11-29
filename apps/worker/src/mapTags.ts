import { clean, parseExifDate, pickSoftware, toInt, type FileRecord } from "@sg/core";

type Tags = Record<string, unknown>;

/** Tags kept verbatim in files.raw (small, human-readable, useful for verification). */
const RAW_KEEP = [
  "FileType",
  "MIMEType",
  "PDFVersion",
  "Identification",
  "Template",
  "AppVersion",
  "CompObjUserType",
  "Creator",
  "CreatorTool",
  "Producer",
  "Software",
  "Generator",
  "Application",
  "Company",
  "Manager",
  "Make",
  "Model",
  "SerialNumber",
  "LensModel",
  "Artist",
  "Copyright",
  "CurrentUser",
  "Keywords",
  "CreateDate",
  "CreationDate",
  "ModifyDate",
  "ModDate",
  "MetadataDate",
  "DateTimeOriginal",
  "LastPrinted",
  "TotalEditTime",
  "Pages",
  "PageCount",
  "Slides",
  "Words",
  "RevisionNumber",
  "Error",
  "Warning",
] as const;

function rawValue(v: unknown): unknown {
  if (v && typeof v === "object" && "rawValue" in v) return (v as { rawValue: unknown }).rawValue;
  if (typeof v === "string") return v.length > 200 ? v.slice(0, 200) : v;
  if (typeof v === "number" || typeof v === "boolean") return v;
  if (Array.isArray(v))
    return v.filter((x) => typeof x === "string" || typeof x === "number").slice(0, 10);
  return undefined;
}

/**
 * Maps ExifTool output to a FileRecord. Pure function (unit-tested with recorded tag sets).
 * Dates come only from embedded metadata (PDF info / Office properties / EXIF / XMP), never from
 * File:FileModifyDate, which in Govdocs1 reflects download time (US-1 AC3).
 */
export function mapTags(
  tags: Tags,
  file: { source_path: string; file_name: string; size_bytes: number; sha256: string },
): FileRecord {
  const fileType = clean(tags.FileType, 40);
  const isPdf = fileType === "PDF";
  const errorTag = clean(tags.Error, 300);
  // PDF "Creator" is the creating application; elsewhere (XMP dc:creator) it names a person.
  const author =
    clean(tags.Author) ??
    clean(tags.Artist) ??
    (isPdf ? null : clean(tags.Creator)) ??
    clean(tags["By-line"]);
  const creatorTool = clean(tags.CreatorTool) ?? (isPdf ? clean(tags.Creator) : null);
  const raw: Record<string, unknown> = {};
  for (const k of RAW_KEEP) {
    const v = rawValue(tags[k]);
    if (v !== undefined && v !== "") raw[k] = v;
  }
  const ext =
    clean(tags.FileTypeExtension, 10)?.toLowerCase() ??
    (file.file_name.includes(".") ? file.file_name.split(".").pop()!.toLowerCase() : null);
  return {
    source_path: file.source_path,
    file_name: file.file_name,
    ext,
    file_type: fileType,
    mime_type: clean(tags.MIMEType, 100),
    size_bytes: file.size_bytes,
    sha256: file.sha256,
    title: clean(tags.Title),
    subject: clean(tags.Subject),
    author,
    last_modified_by: clean(tags.LastModifiedBy),
    company: clean(tags.Company),
    creator_tool: creatorTool,
    producer: clean(tags.Producer),
    software: pickSoftware({
      software: tags.Software,
      creatorTool,
      producer: tags.Producer,
      generator: tags.Generator,
      application: tags.Application,
    }),
    camera_make: clean(tags.Make, 80),
    camera_model: clean(tags.Model, 80),
    page_count: toInt(tags.PageCount) ?? toInt(tags.Pages) ?? toInt(tags.Slides),
    revision: toInt(tags.RevisionNumber),
    word_count: toInt(tags.Words),
    created_at:
      parseExifDate(tags.CreateDate) ??
      parseExifDate(tags.CreationDate) ??
      parseExifDate(tags.DateTimeOriginal) ??
      parseExifDate(tags.DateCreated),
    modified_at:
      parseExifDate(tags.ModifyDate) ??
      parseExifDate(tags.ModDate) ??
      parseExifDate(tags.MetadataDate),
    extract_ok: !errorTag,
    extract_error: errorTag,
    raw,
  };
}
