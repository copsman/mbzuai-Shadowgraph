import { describe, expect, it } from "vitest";
import fc from "fast-check";
import { mulberry32, titleWords, type CandidateFile } from "@sg/core";
import {
  binaryScores,
  subsetCorrect,
  ADDED_WORDS,
  correctAnswer,
  discordant,
  fakeSha,
  inTop,
  makeLeak,
  perturbTitle,
  rankOf,
  rate,
  titleOnlyRanking,
} from "./benchLib";

const src: CandidateFile = {
  id: 7,
  file_name: "000007.doc",
  title: "Annual Water Quality Report for Springfield",
  sha256: "a".repeat(64),
  author: "Smith, John",
  last_modified_by: "jdoe",
  company: "EPA",
  software: "Microsoft Word 10.0",
  created_at: "2004-03-01T10:00:00.000Z",
};

describe("rank helpers", () => {
  it("gives a 1-based rank of the first hit, or null", () => {
    expect(rankOf([3, 5, 7], (x) => x === 5)).toBe(2);
    expect(rankOf([3, 5, 7], (x) => x === 9)).toBeNull();
    expect(inTop(5, 5)).toBe(true);
    expect(inTop(6, 5)).toBe(false);
    expect(inTop(null, 5)).toBe(false);
  });
  it("counts rates and the discordant pairs McNemar needs", () => {
    expect(rate([true, false, true, true])).toEqual({ k: 3, n: 4, p: 0.75 });
    expect(rate([])).toEqual({ k: 0, n: 0, p: 0 });
    expect(discordant([true, true, false, false], [true, false, true, false])).toEqual({
      b: 1,
      c: 1,
    });
  });
});

describe("synthetic leaked copies (pre-registered levels)", () => {
  it("A keeps the title, organization and time but removes the names and changes the hash", () => {
    const l = makeLeak(src, "A", mulberry32(1));
    expect(l).toMatchObject({
      title: src.title,
      company: "EPA",
      created_at: src.created_at,
      author: null,
      last_modified_by: null,
    });
    expect(l.sha256).toMatch(/^[0-9a-f]{64}$/);
    expect(l.sha256).not.toBe(src.sha256);
  });
  it("B perturbs the title; C also removes organization and time", () => {
    const b = makeLeak(src, "B", mulberry32(2));
    expect(b.title).not.toBe(src.title);
    expect(b.company).toBe("EPA");
    const c = makeLeak(src, "C", mulberry32(2));
    expect(c).toMatchObject({ company: null, created_at: null, software: src.software });
  });
  it("is reproducible from the seed", () => {
    expect(makeLeak(src, "B", mulberry32(9))).toEqual(makeLeak(src, "B", mulberry32(9)));
    expect(fakeSha(mulberry32(3))).toBe(fakeSha(mulberry32(3)));
  });
  it("drops exactly one significant word and adds one listed word (property)", () => {
    fc.assert(
      fc.property(
        fc.array(
          fc.constantFrom(
            "annual",
            "water",
            "quality",
            "report",
            "budget",
            "plan",
            "the",
            "of",
            "2004",
          ),
          {
            minLength: 2,
            maxLength: 8,
          },
        ),
        fc.integer(),
        (words, seed) => {
          const title = words.join(" ");
          const out = perturbTitle(title, mulberry32(seed));
          if (new Set(titleWords(title)).size < 2) {
            expect(out).toBe(title);
          } else {
            const tokens = out.split(" ");
            expect(ADDED_WORDS).toContain(tokens[tokens.length - 1]);
            expect(tokens.length).toBe(words.length);
          }
        },
      ),
    );
  });
});

describe("title-only baseline", () => {
  it("ranks candidates by title similarity, ties by id, and drops unrelated titles", () => {
    const c = (id: number, title: string) => ({ ...src, id, title });
    const r = titleOnlyRanking({ title: "Water Quality Report" }, [
      c(3, "Water Quality Report"),
      c(1, "Water Quality Report"),
      c(2, "Water Report"),
      c(4, "Budget plan"),
    ]);
    expect(r.map((x) => x.item.id)).toEqual([1, 3, 2]);
  });
});

describe("simulated-user answer scoring", () => {
  it("needs every gold group, any alternative within a group, ignoring case", () => {
    const gold = [["000727"], ["hecker"]];
    expect(correctAnswer("000727.ppt, written by Mike Hecker", gold)).toBe(true);
    expect(correctAnswer("000727.ppt", gold)).toBe(false);
    expect(
      correctAnswer("ASTROBIOLOGY Field Laboratory report", [
        ["000677", "astrobiology field laboratory"],
      ]),
    ).toBe(true);
    expect(correctAnswer("gave up", [["493"]])).toBe(false);
  });
});

describe("subsetCorrect", () => {
  const qs = [
    { id: "E01", correct: true },
    { id: "E02", correct: false },
    { id: "M05", correct: true },
    { id: "H01", correct: true },
  ];
  it("scores the questions inside and outside a set", () => {
    const ids = new Set(["E01", "M05"]);
    expect(subsetCorrect(qs, ids, "in")).toEqual({ k: 2, n: 2, p: 1 });
    expect(subsetCorrect(qs, ids, "out")).toEqual({ k: 1, n: 2, p: 0.5 });
  });
  it("treats an empty set as 'nothing inside, everything outside'", () => {
    expect(subsetCorrect(qs, new Set(), "out")).toEqual({ k: 3, n: 4, p: 0.75 });
    expect(subsetCorrect(qs, new Set(), "in")).toEqual({ k: 0, n: 0, p: 0 });
  });
});

describe("binaryScores", () => {
  it("computes accuracy, precision, recall and F1 for the positive class", () => {
    const gold = [true, true, false, false, false];
    const pred = [true, false, true, false, false];
    expect(binaryScores(pred, gold)).toEqual({
      n: 5,
      correct: 3,
      accuracy: 0.6,
      precision: 0.5,
      recall: 0.5,
      f1: 0.5,
    });
  });

  it("gives F1 0, not NaN, when nothing is predicted positive", () => {
    const s = binaryScores([false, false, false], [true, false, false]);
    expect(s.accuracy).toBeCloseTo(2 / 3);
    expect(s.f1).toBe(0);
  });

  it("rejects predictions and labels of different length", () => {
    expect(() => binaryScores([true], [true, false])).toThrow();
  });

  it("always answering 'different' scores the majority share and F1 0 (property)", () => {
    fc.assert(
      fc.property(fc.array(fc.boolean(), { minLength: 1, maxLength: 50 }), (gold) => {
        const s = binaryScores(
          gold.map(() => false),
          gold,
        );
        expect(s.accuracy).toBeCloseTo(gold.filter((g) => !g).length / gold.length);
        expect(s.f1).toBe(0);
      }),
    );
  });
});
