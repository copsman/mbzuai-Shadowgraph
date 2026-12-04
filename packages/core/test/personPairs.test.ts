import { describe, expect, it } from "vitest";
import fc from "fast-check";
import {
  candidatePairs,
  describeFileContext,
  personCandidatePairs,
  type PersonFileContext,
} from "../src/identity";
import { normalizeName, type NormalizedName } from "../src/names";

// Blocking over stored person values and the context strings shown to the identity models (`sg identities`).
describe("personCandidatePairs", () => {
  const persons = [
    { id: 10, display_name: "Smith, John" },
    { id: 11, display_name: "J. Smith" },
    { id: 12, display_name: "jsmith" },
    { id: 13, display_name: "Mary Jones" },
    { id: 14, display_name: "   " },
    { id: 15, display_name: "M Jones" },
  ];

  it("pairs name variants by their stored ids and keeps the raw value", () => {
    const pairs = personCandidatePairs(persons);
    const keys = pairs.map((p) => `${p.a.id}-${p.b.id}`);
    expect(keys).toEqual(expect.arrayContaining(["10-11", "10-12", "13-15"]));
    const first = pairs.find((p) => p.a.id === 10 && p.b.id === 11)!;
    expect(first.a.value).toBe("Smith, John");
    expect(first.b.value).toBe("J. Smith");
    expect(first.a.name.norm).toBe(normalizeName("Smith, John")!.norm);
  });

  it("skips values that do not parse as a name", () => {
    const pairs = personCandidatePairs(persons);
    expect(pairs.some((p) => p.a.id === 14 || p.b.id === 14)).toBe(false);
    expect(personCandidatePairs([])).toEqual([]);
  });

  it("gives the same pairs as blocking the parsed names directly (property)", () => {
    fc.assert(
      fc.property(
        fc.array(fc.stringMatching(/^[A-Z][a-z]{1,6},? [A-Z][a-z]{0,6}$/), { maxLength: 25 }),
        (names) => {
          const rows = names.map((display_name, id) => ({ id, display_name }));
          const direct = candidatePairs(
            rows
              .map((r) => ({
                id: r.id,
                value: r.display_name,
                name: normalizeName(r.display_name),
              }))
              .filter((x): x is { id: number; value: string; name: NormalizedName } => !!x.name),
            (x) => x.name,
            (x) => x.id,
          );
          expect(personCandidatePairs(rows)).toEqual(direct);
        },
      ),
    );
  });
});

describe("describeFileContext", () => {
  const none: PersonFileContext = { title: null, company: null, software: null, year: null };

  it("lists title, organization, software and year in that order", () => {
    expect(
      describeFileContext({
        title: "Annual Water Quality Report",
        company: "EPA",
        software: "microsoft word 10",
        year: 2004,
      }),
    ).toBe(
      'title "Annual Water Quality Report", organization EPA, software microsoft word 10, year 2004',
    );
  });

  it("leaves out missing fields and cuts long titles to 80 characters", () => {
    expect(describeFileContext({ ...none, company: "NASA" })).toBe("organization NASA");
    expect(describeFileContext({ ...none, title: "x".repeat(100) })).toBe(
      `title "${"x".repeat(80)}"`,
    );
  });

  it("says so when the file has no other metadata", () => {
    expect(describeFileContext(none)).toBe("no other metadata");
    expect(describeFileContext({ title: "", company: "", software: "", year: 0 })).toBe(
      "no other metadata",
    );
  });
});
