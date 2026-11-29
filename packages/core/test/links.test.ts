import { describe, expect, it } from "vitest";
import fc from "fast-check";
import {
  allPairsEdgeCount,
  duplicateEdges,
  hubEdges,
  temporalContext,
  temporalEdges,
  type LinkFile,
} from "../src/links";
import { checkFile, softwareReleaseYear } from "../src/inconsistency";

const base: LinkFile = {
  id: 1,
  sha256: "a".repeat(64),
  created_at: null,
  author_key: null,
  author_raw: null,
  author_generic: false,
  lmb_key: null,
  lmb_raw: null,
  lmb_generic: false,
  software_key: null,
  software_raw: null,
  software_generic: false,
  device_key: null,
  device_raw: null,
};
const mk = (o: Partial<LinkFile>): LinkFile => ({ ...base, ...o });

describe("hubEdges", () => {
  it("links files to person, software and device hubs with evidence", () => {
    const edges = hubEdges([
      mk({
        id: 1,
        author_key: "john smith",
        author_raw: "Smith, John",
        lmb_key: "jsmith",
        lmb_raw: "jsmith",
        software_key: "microsoft word 10",
        software_raw: "microsoft word 10",
        device_key: "Canon|EOS",
        device_raw: "Canon EOS",
      }),
    ]);
    expect(edges.map((e) => e.rule).sort()).toEqual([
      "authored_by",
      "captured_with",
      "created_with",
      "last_modified_by",
    ]);
    expect(edges.every((e) => e.evidence.fields.length > 0)).toBe(true);
    expect(edges.find((e) => e.rule === "authored_by")!.evidence.fields[0]).toEqual({
      file_id: 1,
      field: "author",
      value: "Smith, John",
    });
  });
  it("does not duplicate an author who is also the last editor, and flags generic hubs", () => {
    const edges = hubEdges([mk({ author_key: "admin", lmb_key: "admin", author_generic: true })]);
    expect(edges).toHaveLength(1);
    expect(edges[0]!.generic).toBe(true);
  });
});

describe("duplicateEdges", () => {
  it("star-links copies to the lowest id", () => {
    const e = duplicateEdges([
      mk({ id: 5, sha256: "b".repeat(64) }),
      mk({ id: 2, sha256: "b".repeat(64) }),
      mk({ id: 9, sha256: "b".repeat(64) }),
      mk({ id: 3 }),
    ]);
    expect(e).toHaveLength(2);
    expect(e.every((x) => x.dst_key === "2")).toBe(true);
  });
});

describe("temporalEdges", () => {
  const sw = { software_key: "pagemaker 7", software_raw: "pagemaker 7" };
  it("links files created within the window in the same context, as a chain", () => {
    const files = [
      mk({ id: 1, sha256: "1".repeat(64), created_at: "2005-01-01T10:00:00.000Z", ...sw }),
      mk({ id: 2, sha256: "2".repeat(64), created_at: "2005-01-01T10:06:00.000Z", ...sw }),
      mk({ id: 3, sha256: "3".repeat(64), created_at: "2005-01-01T10:12:00.000Z", ...sw }),
      mk({ id: 4, sha256: "4".repeat(64), created_at: "2005-01-01T11:00:00.000Z", ...sw }),
    ];
    const e = temporalEdges(files);
    expect(e.map((x) => `${x.src_key}-${x.dst_key}`)).toEqual(["1-2", "2-3"]);
    expect(e[0]!.evidence.detail).toMatchObject({ gap_minutes: 6, context: "software" });
  });
  it("requires a second signal for generic software", () => {
    const g = { software_key: "microsoft word 10", software_raw: "w", software_generic: true };
    expect(temporalContext(mk({ ...g }))).toBeNull();
    expect(temporalContext(mk({ ...g, author_key: "john smith" }))?.key).toContain(
      "software+author",
    );
    expect(temporalContext(mk({ ...g, author_key: "admin", author_generic: true }))).toBeNull();
    expect(temporalContext(mk({ device_key: "Canon|X" }))?.key).toBe("device:Canon|X");
  });
  it("never links files further apart than the window (property)", () => {
    fc.assert(
      fc.property(
        fc.array(fc.integer({ min: 0, max: 600 }), { maxLength: 40 }),
        fc.integer({ min: 1, max: 30 }),
        (mins, w) => {
          const files = mins.map((m, i) =>
            mk({
              id: i + 1,
              sha256: String(i).padStart(64, "0"),
              created_at: new Date(Date.UTC(2005, 0, 1, 0, m)).toISOString(),
              ...sw,
            }),
          );
          for (const e of temporalEdges(files, { windowMinutes: w }))
            expect((e.evidence.detail as { gap_minutes: number }).gap_minutes).toBeLessThanOrEqual(
              w,
            );
        },
      ),
    );
  });
});

describe("allPairsEdgeCount", () => {
  it("counts n(n-1)/2 per shared hub", () => {
    const files = [1, 2, 3, 4].map((id) => mk({ id, author_key: "x" }));
    expect(allPairsEdgeCount(files)).toBe(6);
    expect(allPairsEdgeCount(files.map((f) => ({ ...f, author_generic: true })))).toBe(0);
    expect(
      allPairsEdgeCount(
        files.map((f) => ({ ...f, author_generic: true })),
        true,
      ),
    ).toBe(6);
  });
});

describe("consistency flags", () => {
  it("detects modified-before-created, post-collection and pre-release dates", () => {
    expect(
      checkFile({
        created_at: "2005-01-02T00:00:00.000Z",
        modified_at: "2005-01-01T00:00:00.000Z",
        software: null,
      }).map((f) => f.rule),
    ).toEqual(["modified_before_created"]);
    expect(
      checkFile({
        created_at: "2012-01-01T00:00:00.000Z",
        modified_at: "2013-01-01T00:00:00.000Z",
        software: null,
      }).map((f) => f.rule),
    ).toEqual(["date_after_collection"]);
    expect(
      checkFile({
        created_at: "1999-05-01T00:00:00.000Z",
        modified_at: null,
        software: "microsoft word 11",
      }).map((f) => f.rule),
    ).toEqual(["created_before_software_release"]);
    expect(
      checkFile({
        created_at: "2004-05-01T00:00:00.000Z",
        modified_at: "2004-06-01T00:00:00.000Z",
        software: "microsoft word 11",
      }),
    ).toEqual([]);
    expect(softwareReleaseYear("acrobat distiller 7")).toBe(2005);
    expect(softwareReleaseYear(null)).toBeNull();
  });
});
