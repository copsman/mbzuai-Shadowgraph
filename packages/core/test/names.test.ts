import { describe, expect, it } from "vitest";
import fc from "fast-check";
import { normalizeName } from "../src/names";
import { clean, fold, toInt } from "../src/text";
import { normalizeSoftware, pickSoftware } from "../src/software";
import { isGenericPerson, isGenericSoftware } from "../src/generic";

describe("normalizeName", () => {
  it("handles 'Last, First', honorifics, emails and logins", () => {
    expect(normalizeName("Smith, John A.")?.norm).toBe("john a smith");
    expect(normalizeName("Dr. John Smith Jr.")?.norm).toBe("john smith");
    const e = normalizeName("john.smith@epa.gov")!;
    expect(e.norm).toBe("john smith");
    expect(e.isEmailOrLogin).toBe(true);
    const l = normalizeName("jsmith")!;
    expect(l.isEmailOrLogin).toBe(true);
    expect(l.tokens).toEqual(["jsmith"]);
    expect(normalizeName("J. Smith")).toMatchObject({ surname: "smith", firstInitial: "j" });
  });
  it("marks organizations and rejects placeholders", () => {
    expect(normalizeName("U.S. Census Bureau - Population Division")?.isOrganization).toBe(true);
    expect(normalizeName("USDA APHIS")?.isOrganization).toBe(true);
    expect(normalizeName("FDA.CDER")?.isOrganization).toBe(true);
    expect(normalizeName("Jon Heal")?.isOrganization).toBe(false);
    expect(normalizeName("  ")).toBeNull();
    expect(normalizeName("_")).toBeNull();
    expect(normalizeName(undefined)).toBeNull();
  });
  it.each([
    ["0@0 !", "0"],
    ["Mr jsmith@localhost", "jsmith"],
  ])(
    "treats %j like the bare address it becomes after cleaning (regression: fast-check seed 2016337007)",
    (v, norm) => {
      const a = normalizeName(v)!;
      expect(a.norm).toBe(norm);
      expect(normalizeName(a.norm)?.norm).toBe(a.norm);
      expect(a.raw).toBe(v);
    },
  );
  it("is idempotent on its normalized form (property)", () => {
    fc.assert(
      fc.property(fc.string({ maxLength: 40 }), (s) => {
        const a = normalizeName(s);
        if (!a) return;
        const b = normalizeName(a.norm);
        expect(b?.norm).toBe(a.norm);
      }),
    );
  });
});

describe("text helpers", () => {
  it("clean collapses whitespace and drops placeholders", () => {
    expect(clean("  a \n b ")).toBe("a b");
    expect(clean(["x", 1, "y"])).toBe("x; y");
    expect(clean("Untitled")).toBeNull();
    expect(clean("x".repeat(400))?.length).toBe(300);
    expect(clean({})).toBeNull();
  });
  it("toInt accepts non-negative integers only", () => {
    expect(toInt("12")).toBe(12);
    expect(toInt(3.7)).toBe(3);
    expect(toInt(-1)).toBeNull();
    expect(toInt("abc")).toBeNull();
  });
  it("fold strips accents and punctuation", () => {
    expect(fold("José  O'Neil")).toBe("jose o neil");
  });
});

describe("software normalization", () => {
  it("keeps the product line and major version", () => {
    expect(normalizeSoftware("Microsoft Word 10.0")).toBe("microsoft word 10");
    expect(normalizeSoftware("Acrobat Distiller 6.0.1 (Windows)")).toBe("acrobat distiller 6");
    expect(normalizeSoftware("")).toBeNull();
    expect(normalizeSoftware("Microsoft Word - annual report 2004.doc")).toBe("microsoft word");
  });
  it("picks the most specific source", () => {
    expect(
      pickSoftware({
        software: null,
        creatorTool: "PScript5.dll Version 5.2",
        producer: "Acrobat Distiller 5.0",
      }),
    ).toBe("pscript5 dll 5");
    expect(pickSoftware({ producer: "GPL Ghostscript 8.15" })).toBe("gpl ghostscript 8");
    expect(pickSoftware({})).toBeNull();
  });
});

describe("generic values", () => {
  it("flags stoplist, organizations and very frequent values", () => {
    expect(isGenericPerson("administrator", 3, 20000, false)).toEqual({
      generic: true,
      reason: "stoplist",
    });
    expect(isGenericPerson("user 1", 3, 20000, false).generic).toBe(true);
    expect(isGenericPerson("usda aphis", 3, 20000, true).reason).toBe("organization");
    expect(isGenericPerson("john smith", 400, 20000, false).reason).toBe("frequency");
    expect(isGenericPerson("john smith", 4, 20000, false).generic).toBe(false);
    expect(isGenericSoftware(3000, 20000)).toBe(true);
    expect(isGenericSoftware(348, 19554)).toBe(true);
    expect(isGenericSoftware(30, 20000)).toBe(false);
  });
});
