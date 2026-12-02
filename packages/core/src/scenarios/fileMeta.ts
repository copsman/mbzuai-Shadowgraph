import { parseExifDate } from "../dates";

/**
 * Pure parsers for metadata read from a dropped file in the browser (US-20). The browser reads the bytes (Web Crypto,
 * pdf-lib, JSZip, exifr); these functions turn the raw strings into fields. Nothing is uploaded.
 */
export interface DroppedMeta {
  file_name: string;
  sha256: string;
  file_type: string | null;
  title?: string | null;
  author?: string | null;
  last_modified_by?: string | null;
  company?: string | null;
  software?: string | null;
  created_at?: string | null;
  modified_at?: string | null;
  camera?: string | null;
  read: string[]; // which parts could be read, e.g. ["hash", "pdf info"]
}

/** PDF date "D:20040301120000-05'00'" → ISO (UTC); null when invalid. */
export function parsePdfDate(s: string | null | undefined): string | null {
  if (!s) return null;
  const m = /^(?:D:)?(\d{4})(\d{2})?(\d{2})?(\d{2})?(\d{2})?(\d{2})?(Z|[+-]\d{2}'?\d{2}'?)?/.exec(
    s.trim(),
  );
  if (!m) return null;
  const [, y, mo = "01", d = "01", h = "00", mi = "00", se = "00", tz] = m;
  let iso = `${y}-${mo}-${d}T${h}:${mi}:${se}`;
  if (tz && tz !== "Z") iso += `${tz.slice(0, 3)}:${tz.replace(/'/g, "").slice(3, 5) || "00"}`;
  else iso += "Z";
  const t = new Date(iso);
  return Number.isNaN(t.getTime()) ? null : t.toISOString();
}

/** A date read by exifr (Date object or "2004:03:01 12:00:00") → ISO; camera clocks have no zone (read as UTC). */
export function exifDateToIso(v: unknown): string | null {
  if (v instanceof Date) return Number.isNaN(v.getTime()) ? null : v.toISOString();
  return parseExifDate(v);
}

const decode = (s: string) =>
  s
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, "&")
    .trim();

function tag(xml: string, name: string): string | null {
  const re = new RegExp(
    `<(?:[a-zA-Z]+:)?${name}(?:\\s[^>]*)?>([\\s\\S]*?)</(?:[a-zA-Z]+:)?${name}>`,
  );
  const m = re.exec(xml);
  const v = m ? decode(m[1]!) : "";
  return v ? v : null;
}

/** Office Open XML docProps/core.xml → title, author, last editor, dates. */
export function parseCoreXml(xml: string) {
  return {
    title: tag(xml, "title"),
    author: tag(xml, "creator"),
    last_modified_by: tag(xml, "lastModifiedBy"),
    created_at: tag(xml, "created"),
    modified_at: tag(xml, "modified"),
  };
}

/** Office Open XML docProps/app.xml → application (+ version) and company. */
export function parseAppXml(xml: string) {
  const app = tag(xml, "Application");
  const version = tag(xml, "AppVersion");
  return {
    software: app ? (version ? `${app} ${version.split(".")[0]}` : app) : null,
    company: tag(xml, "Company"),
  };
}

const EXT_TYPE: Record<string, string> = {
  pdf: "PDF",
  doc: "DOC",
  docx: "DOCX",
  xls: "XLS",
  xlsx: "XLSX",
  ppt: "PPT",
  pptx: "PPTX",
  jpg: "JPEG",
  jpeg: "JPEG",
  tif: "TIFF",
  tiff: "TIFF",
  png: "PNG",
  gif: "GIF",
  rtf: "RTF",
  txt: "TXT",
  html: "HTML",
  htm: "HTML",
};

export function fileTypeFromName(name: string): string | null {
  const ext = name.toLowerCase().split(".").pop() ?? "";
  return EXT_TYPE[ext] ?? (ext ? ext.toUpperCase() : null);
}
