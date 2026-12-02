"use client";

import {
  exifDateToIso,
  fileTypeFromName,
  parseAppXml,
  parseCoreXml,
  type DroppedMeta,
} from "@sg/core/scenarios/fileMeta";

export const MAX_DROP_BYTES = 60 * 1024 * 1024;

async function sha256Hex(buf: ArrayBuffer): Promise<string> {
  const d = await crypto.subtle.digest("SHA-256", buf);
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/**
 * Reads a dropped file's metadata in the browser (US-20). Nothing is uploaded: only the fields returned here are
 * sent to the server. Legacy Office (.doc/.xls/.ppt) and other formats give the content hash and name only.
 */
export async function readDroppedFile(file: File): Promise<DroppedMeta> {
  if (file.size > MAX_DROP_BYTES)
    throw new Error("File is larger than 60 MB; enter its details by hand instead.");
  const buf = await file.arrayBuffer();
  const meta: DroppedMeta = {
    file_name: file.name,
    sha256: await sha256Hex(buf),
    file_type: fileTypeFromName(file.name),
    read: ["content hash"],
  };
  const type = meta.file_type;
  try {
    if (type === "PDF") {
      const { PDFDocument } = await import("pdf-lib");
      const pdf = await PDFDocument.load(buf, {
        updateMetadata: false,
        ignoreEncryption: true,
        throwOnInvalidObject: false,
      });
      meta.title = pdf.getTitle() ?? null;
      meta.author = pdf.getAuthor() ?? null;
      meta.software = pdf.getCreator() ?? pdf.getProducer() ?? null;
      meta.created_at = pdf.getCreationDate()?.toISOString() ?? null;
      meta.modified_at = pdf.getModificationDate()?.toISOString() ?? null;
      meta.read.push("PDF document information");
    } else if (type === "DOCX" || type === "XLSX" || type === "PPTX") {
      const { default: JSZip } = await import("jszip");
      const zip = await JSZip.loadAsync(buf);
      const core = await zip.file("docProps/core.xml")?.async("string");
      const app = await zip.file("docProps/app.xml")?.async("string");
      if (core) Object.assign(meta, parseCoreXml(core));
      if (app) Object.assign(meta, parseAppXml(app));
      if (core || app) meta.read.push("Office document properties");
    } else if (type === "JPEG" || type === "TIFF" || type === "PNG") {
      const exifr = (await import("exifr")).default;
      const x = (await exifr.parse(buf, [
        "Make",
        "Model",
        "DateTimeOriginal",
        "CreateDate",
        "Software",
        "Artist",
        "ImageDescription",
      ])) as Record<string, unknown> | undefined;
      if (x) {
        meta.camera = [x.Make, x.Model].filter(Boolean).join(" ") || null;
        meta.created_at = exifDateToIso(x.DateTimeOriginal ?? x.CreateDate);
        meta.software = (x.Software as string) ?? null;
        meta.author = (x.Artist as string) ?? null;
        meta.title = (x.ImageDescription as string) ?? null;
        meta.read.push("EXIF");
      }
    }
  } catch {
    meta.read.push("(embedded metadata could not be read)");
  }
  return meta;
}
