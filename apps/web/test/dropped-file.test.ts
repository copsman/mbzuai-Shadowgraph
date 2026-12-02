// @vitest-environment node
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import JSZip from "jszip";
import { describe, expect, it } from "vitest";
import { MAX_DROP_BYTES, readDroppedFile } from "@/lib/readDroppedFile";

// The leak-trace drop zone reads metadata in the browser (US-20). These tests feed it the repository's fixture
// files, whose metadata is known (scripts/make-fixtures.sh), through the same code path.
const FIX = path.resolve(__dirname, "../../../fixtures/files");
const asFile = (name: string, bytes: Uint8Array) => new File([new Uint8Array(bytes)], name);
const fixture = (name: string) => asFile(name, readFileSync(path.join(FIX, name)));

describe("reading a dropped file (never uploaded)", () => {
  it("hashes any file with SHA-256", async () => {
    const bytes = readFileSync(path.join(FIX, "unknown.bin"));
    const m = await readDroppedFile(asFile("unknown.bin", bytes));
    expect(m.sha256).toBe(createHash("sha256").update(bytes).digest("hex"));
    expect(m.read).toEqual(["content hash"]);
    expect(m.file_type).toBe("BIN");
  });
  it("reads a PDF's document information", async () => {
    const m = await readDroppedFile(fixture("report_a.pdf"));
    expect(m).toMatchObject({
      file_type: "PDF",
      title: "Annual Water Quality Report",
      author: "Smith, John",
    });
    expect(m.software).toMatch(/Microsoft Word|Acrobat/);
    expect(m.created_at?.slice(0, 10)).toBe("2005-03-01");
    expect(m.read).toContain("PDF document information");
  });
  it("reads a photo's camera and capture time", async () => {
    const m = await readDroppedFile(fixture("photo_1.jpg"));
    expect(m).toMatchObject({
      file_type: "JPEG",
      camera: "Canon Canon EOS 10D",
      author: "Mary Jones",
    });
    expect(m.created_at).toBe("2004-06-01T14:00:00.000Z");
  });
  it("reads Office Open XML properties", async () => {
    const zip = new JSZip();
    zip.file(
      "docProps/core.xml",
      "<cp:coreProperties><dc:title>Leaked budget</dc:title><dc:creator>Smith, John</dc:creator><cp:lastModifiedBy>jdoe</cp:lastModifiedBy><dcterms:created>2004-03-01T10:00:00Z</dcterms:created></cp:coreProperties>",
    );
    zip.file(
      "docProps/app.xml",
      "<Properties><Application>Microsoft Office Word</Application><AppVersion>12.0000</AppVersion><Company>EPA</Company></Properties>",
    );
    const m = await readDroppedFile(
      asFile("budget.docx", await zip.generateAsync({ type: "uint8array" })),
    );
    expect(m).toMatchObject({
      title: "Leaked budget",
      author: "Smith, John",
      last_modified_by: "jdoe",
      company: "EPA",
      software: "Microsoft Office Word 12",
    });
  });
  it("says when embedded metadata could not be read, and refuses huge files", async () => {
    const m = await readDroppedFile(asFile("broken.pdf", new TextEncoder().encode("not a pdf")));
    expect(m.read).toContain("(embedded metadata could not be read)");
    const big = {
      name: "big.pdf",
      size: MAX_DROP_BYTES + 1,
      arrayBuffer: async () => new ArrayBuffer(0),
    } as unknown as File;
    await expect(readDroppedFile(big)).rejects.toThrow(/larger than 60 MB/);
  });
});
