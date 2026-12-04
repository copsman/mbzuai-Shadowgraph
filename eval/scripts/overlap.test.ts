import { readFileSync } from "node:fs";
import path from "node:path";
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { FEW_SHOT, FEW_SHOT_HELDOUT } from "@sg/ai";
import {
  contentWords,
  findOverlaps,
  jaccard,
  sameShape,
  sqlShape,
  type TestQuestion,
} from "./overlap";

const root = path.resolve(import.meta.dirname, "../..");
const questions = JSON.parse(
  readFileSync(path.join(root, "eval/data/nl2sql/questions.json"), "utf8"),
) as TestQuestion[];
const manual = JSON.parse(
  readFileSync(path.join(root, "eval/data/nl2sql/fewshot_overlap.json"), "utf8"),
) as { overlap: { id: string; example: number }[] };

describe("few-shot overlap check", () => {
  it("finds every overlap on the manual list for the production examples", () => {
    const hits = findOverlaps(FEW_SHOT, questions);
    for (const m of manual.overlap)
      expect(
        hits.some((h) => h.id === m.id && h.example === m.example),
        m.id,
      ).toBe(true);
  });
  it("finds no test question that overlaps a held-out example", () => {
    expect(findOverlaps(FEW_SHOT_HELDOUT, questions)).toEqual([]);
  });
  it("flags any test question shown as its own example (property)", () => {
    fc.assert(
      fc.property(fc.constantFrom(...questions), (q) => {
        const hits = findOverlaps([{ q: q.question, sql: q.gold_sql }], [q]);
        expect(hits).toEqual([{ id: q.id, example: 1, text: 1, shape: true }]);
      }),
    );
  });
  it("treats shape matching as symmetric (property)", () => {
    const shapes = [...questions.map((q) => q.gold_sql), ...FEW_SHOT.map((e) => e.sql)].map(
      sqlShape,
    );
    fc.assert(
      fc.property(fc.constantFrom(...shapes), fc.constantFrom(...shapes), (a, b) => {
        expect(sameShape(a, b)).toBe(sameShape(b, a));
      }),
    );
  });
});

describe("sqlShape", () => {
  it("ignores literal values, so a different camera brand is the same filter", () => {
    expect(
      sameShape(
        sqlShape("SELECT file_id FROM v_files WHERE camera_make ILIKE '%nikon%'"),
        sqlShape("SELECT file_name FROM v_files WHERE camera_make ILIKE '%canon title%'"),
      ),
    ).toBe(true);
  });
  it("reads filters in subqueries, grouped columns and join conditions on a value", () => {
    const s = sqlShape(
      "SELECT f.file_type, count(*) FROM v_flags g JOIN v_files f ON f.file_id = g.file_id AND g.flag = 'x' " +
        "WHERE f.file_id IN (SELECT file_id FROM v_file_people WHERE role = 'authored_by') GROUP BY f.file_type",
    );
    expect([...s.views].sort()).toEqual(["v_file_people", "v_files", "v_flags"]);
    expect([...s.keys].sort()).toEqual(["file_id", "file_type", "flag", "role"]);
    expect(s).toMatchObject({ aggregate: true, grouped: true });
  });
  it("does not read a column inside a longer name", () => {
    expect([...sqlShape("SELECT 1 FROM v_people WHERE normalized_name = 'a'").keys]).toEqual([
      "normalized_name",
    ]);
  });
  it("needs a shared key column unless neither query has one", () => {
    const count = (where: string) => sqlShape(`SELECT count(*) FROM v_files ${where}`);
    expect(sameShape(count(""), count(""))).toBe(true);
    expect(sameShape(count(""), count("WHERE size_bytes > 1"))).toBe(false);
    expect(sameShape(count("WHERE title IS NULL"), count("WHERE size_bytes > 1"))).toBe(false);
    expect(
      sameShape(count("WHERE title IS NULL"), count("WHERE title IS NULL AND ext = 'a'")),
    ).toBe(true);
  });
  it("separates listing from counting and grouping", () => {
    const list = sqlShape("SELECT file_id FROM v_files WHERE ext = 'pdf'");
    const count = sqlShape("SELECT count(*) FROM v_files WHERE ext = 'pdf'");
    const grouped = sqlShape("SELECT ext, count(*) FROM v_files WHERE ext = 'pdf' GROUP BY ext");
    expect(sameShape(list, count) || sameShape(count, grouped)).toBe(false);
  });
});

describe("question similarity", () => {
  it("drops short words and stopwords", () => {
    expect([...contentWords("How many of the PDF files are there?")]).toEqual(["pdf", "files"]);
  });
  it("is Jaccard on content words, and 0 for two empty sets", () => {
    expect(jaccard(new Set(["a", "b"]), new Set(["b", "c"]))).toBeCloseTo(1 / 3);
    expect(jaccard(new Set(), new Set())).toBe(0);
  });
});
