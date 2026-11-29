import { describe, expect, it } from "vitest";
import { mapTags } from "../src/mapTags";

const file = {
  source_path: "govdocs1/000/000001.doc",
  file_name: "000001.doc",
  size_bytes: 40960,
  sha256: "f".repeat(64),
};

describe("mapTags", () => {
  it("maps Office tags (recorded from a Govdocs1 .doc)", () => {
    const r = mapTags(
      {
        FileType: "DOC",
        FileTypeExtension: "doc",
        MIMEType: "application/msword",
        Title: "_",
        Author: "",
        LastModifiedBy: " ",
        Software: "Microsoft Word 10.0",
        Company: "",
        FileModifyDate: { rawValue: "2009:02:06 01:12:26Z" },
        CreateDate: { rawValue: "2005:08:25 20:50:00" },
        ModifyDate: { rawValue: "2005:08:25 20:54:00" },
        RevisionNumber: 6,
        Words: 297,
        Pages: 2,
      },
      file,
    );
    expect(r).toMatchObject({
      file_type: "DOC",
      ext: "doc",
      title: null,
      author: null,
      last_modified_by: null,
      software: "microsoft word 10",
      page_count: 2,
      revision: 6,
      word_count: 297,
      extract_ok: true,
      created_at: "2005-08-25T20:50:00.000Z",
      modified_at: "2005-08-25T20:54:00.000Z",
    });
    expect(r.raw).not.toHaveProperty("FileModifyDate"); // filesystem time is never used
  });
  it("treats PDF Creator as a tool and XMP Creator elsewhere as a person", () => {
    expect(
      mapTags(
        { FileType: "PDF", Creator: "Microsoft Word - a.doc", Author: "US Census Bureau" },
        file,
      ),
    ).toMatchObject({
      creator_tool: "Microsoft Word - a.doc",
      author: "US Census Bureau",
      software: "microsoft word",
    });
    expect(
      mapTags({ FileType: "JPEG", Creator: ["Jane Doe"], Make: "Canon", Model: "EOS" }, file),
    ).toMatchObject({ author: "Jane Doe", camera_make: "Canon" });
  });
  it("marks ExifTool errors as failed extraction with the reason", () => {
    const r = mapTags({ Error: "Unknown file type" }, { ...file, file_name: "x.unk" });
    expect(r.extract_ok).toBe(false);
    expect(r.extract_error).toBe("Unknown file type");
    expect(r.ext).toBe("unk");
  });
});
