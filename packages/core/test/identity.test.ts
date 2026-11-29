import { describe, expect, it } from "vitest";
import fc from "fast-check";
import { baselineSamePerson, blockingKeys, candidatePairs } from "../src/identity";
import { normalizeName, type NormalizedName } from "../src/names";
import { jaroWinkler, tokenJaccard } from "../src/similarity";
import { UnionFind } from "../src/unionFind";

const n = (s: string) => normalizeName(s)!;

describe("similarity", () => {
  it("jaroWinkler matches known values", () => {
    expect(jaroWinkler("martha", "marhta")).toBeCloseTo(0.961, 3);
    expect(jaroWinkler("abc", "abc")).toBe(1);
    expect(jaroWinkler("", "abc")).toBe(0);
  });
  it("jaroWinkler is symmetric and bounded (property)", () => {
    fc.assert(
      fc.property(fc.string({ maxLength: 12 }), fc.string({ maxLength: 12 }), (a, b) => {
        const x = jaroWinkler(a, b);
        expect(x).toBeGreaterThanOrEqual(0);
        expect(x).toBeLessThanOrEqual(1 + 1e-9);
        expect(jaroWinkler(b, a)).toBeCloseTo(x, 9);
      }),
    );
  });
  it("tokenJaccard", () => {
    expect(tokenJaccard("john smith", "smith john")).toBe(1);
    expect(tokenJaccard("a b", "b c")).toBeCloseTo(1 / 3);
    expect(tokenJaccard("", "")).toBe(1);
  });
});

describe("blocking", () => {
  it("puts name variants in the same block", () => {
    expect(blockingKeys(n("John Smith"))).toContain("s:smith");
    expect(blockingKeys(n("jsmith"))).toContain("s:smith");
    expect(blockingKeys(n("smithj"))).toContain("s:smith");
    expect(blockingKeys(n("US Census Bureau"))).toEqual([]);
  });
  it("only pairs names that share a key; pairs are unique and symmetric-free", () => {
    const items = ["John Smith", "J. Smith", "jsmith", "Mary Jones", "M Jones", "Bob Brown"].map(
      (s, i) => ({ id: i, name: n(s) }),
    );
    const pairs = candidatePairs(
      items,
      (x) => x.name,
      (x) => x.id,
    );
    const keys = pairs.map((p) => [p.a.id, p.b.id].sort().join("-"));
    expect(new Set(keys).size).toBe(keys.length);
    expect(keys).toContain("0-1");
    expect(keys).toContain("3-4");
    expect(keys.some((k) => k.includes("5"))).toBe(false);
  });
  it("never produces more pairs than all-pairs (property)", () => {
    fc.assert(
      fc.property(
        fc.array(fc.stringMatching(/^[A-Z][a-z]{1,6} [A-Z][a-z]{2,6}$/), { maxLength: 30 }),
        (names) => {
          const items = names
            .map((s, i) => ({ id: i, name: normalizeName(s) as NormalizedName }))
            .filter((x) => x.name);
          const pairs = candidatePairs(
            items,
            (x) => x.name,
            (x) => x.id,
          );
          expect(pairs.length).toBeLessThanOrEqual((items.length * (items.length - 1)) / 2);
          for (const p of pairs)
            expect(blockingKeys(p.a.name).some((k) => blockingKeys(p.b.name).includes(k))).toBe(
              true,
            );
        },
      ),
    );
  });
});

describe("baselineSamePerson", () => {
  it("accepts compatible variants and rejects different people", () => {
    expect(baselineSamePerson(n("John Smith"), n("J. Smith")).same).toBe(true);
    expect(baselineSamePerson(n("John Smith"), n("jsmith")).same).toBe(true);
    expect(baselineSamePerson(n("John Smith"), n("Smith, John")).same).toBe(true);
    expect(baselineSamePerson(n("John Smith"), n("Mary Smith")).same).toBe(false);
    expect(baselineSamePerson(n("John Smith"), n("Bob Brown")).same).toBe(false);
  });
});

describe("UnionFind", () => {
  it("groups transitively", () => {
    const uf = new UnionFind<number>();
    uf.union(1, 2);
    uf.union(2, 3);
    uf.find(4);
    const groups = [...uf.groups().values()].map((g) => g.sort()).sort();
    expect(groups).toEqual([[1, 2, 3], [4]]);
    expect(uf.find(3)).toBe(uf.find(1));
  });
});

import { constrainedClusters } from "../src/unionFind";
describe("constrainedClusters", () => {
  it("does not chain two people judged different through an ambiguous login", () => {
    const { groups, skipped } = constrainedClusters(
      ["david johnston", "jill johnston", "johnstond"],
      [
        { a: "david johnston", b: "johnstond", score: 0.95 },
        { a: "jill johnston", b: "johnstond", score: 0.75 },
      ],
      [{ a: "david johnston", b: "jill johnston" }],
    );
    const sets = [...groups.values()].map((g) => g.sort());
    expect(sets).toContainEqual(["david johnston", "johnstond"]);
    expect(sets).toContainEqual(["jill johnston"]);
    expect(skipped).toBe(1);
  });
});

import { initialsConflict, nameFacts } from "../src/identity";
describe("identity v2 facts", () => {
  const facts = (x: string, y: string) => {
    const a = normalizeName(x)!;
    const b = normalizeName(y)!;
    const fa = nameFacts(a, b.surname);
    const fb = nameFacts(b, a.surname ?? fa.family_name);
    return { fa, fb: b.tokens.length === 1 ? nameFacts(b, fa.family_name) : fb };
  };
  it.each([
    ["William Johnson", "bjohnson", true],
    ["Neal Davis", "sdavis", true],
    ["michael p. shaw", "tshaw", true],
    ["John Smith", "jsmith", false],
    ["John Smith", "smithj", false],
    ["John Smith", "J. Smith", false],
    ["John Smith", "Mary Smith", true],
    ["Dawn Wilczek", "wilczek", false],
  ])("%s vs %s -> conflict=%s", (x, y, want) => {
    const { fa, fb } = facts(x, y);
    expect(initialsConflict(fa, fb)).toBe(want);
  });
});
