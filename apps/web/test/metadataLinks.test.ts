import { describe, expect, it } from "vitest";
import { hubHref, metadataLinks } from "@/lib/metadataLinks";

const out = (rule: string, other_type: string, other_id: number) => ({
  rule,
  direction: "out",
  other_type,
  other_id,
});

describe("metadataLinks (#62)", () => {
  it("links author, last editor, software and camera to the pages Connections uses", () => {
    expect(
      metadataLinks(
        { author: "Smith, John", last_modified_by: "Jane Doe", camera_model: "DSC-P72" },
        [
          out("authored_by", "person", 3),
          out("last_modified_by", "person", 4),
          out("created_with", "software", 7),
          out("captured_with", "device", 2),
          { rule: "duplicate_of", direction: "in", other_type: "file", other_id: 9 },
        ],
      ),
    ).toEqual({
      author: "/people/person-3",
      last_modified_by: "/people/person-4",
      software: "/hubs/software/7",
      camera_model: "/hubs/device/2",
    });
  });

  it("links a last editor who is the author under another spelling to the author's page", () => {
    expect(
      metadataLinks({ author: "Smith, John", last_modified_by: "John Smith" }, [
        out("authored_by", "person", 3),
      ]),
    ).toEqual({ author: "/people/person-3", last_modified_by: "/people/person-3" });
  });

  it("does not guess a link for an editor who is someone else without an edge", () => {
    expect(
      metadataLinks({ author: "Smith, John", last_modified_by: "Jane Doe" }, [
        out("authored_by", "person", 3),
      ]),
    ).toEqual({
      author: "/people/person-3",
    });
  });

  it("puts the camera link on the make when there is no model, and links nothing without edges", () => {
    expect(metadataLinks({ camera_make: "Canon" }, [out("captured_with", "device", 5)])).toEqual({
      camera_make: "/hubs/device/5",
    });
    expect(metadataLinks({ author: "Smith, John" }, [])).toEqual({});
  });

  it("builds hub links", () => {
    expect(hubHref("file", 1)).toBe("/files/1");
    expect(hubHref("person", 2)).toBe("/people/person-2");
    expect(hubHref("software", 3)).toBe("/hubs/software/3");
  });
});
