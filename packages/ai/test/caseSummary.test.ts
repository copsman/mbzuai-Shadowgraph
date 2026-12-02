import { describe, expect, it } from "vitest";
import type { OpenAiJson } from "../src/openai/client";
import { summarizeCase, templateCaseSummary, type CaseFacts } from "../src/scenarios/summary";

const leak: CaseFacts = {
  scenario: "leak",
  subject: "Budget 2005",
  leads: [
    { label: "Budget 2005 (final)", score: 0.97, evidence: ["identical content (same SHA-256)"] },
    { label: "Budget draft", score: 0.4, evidence: ["title matches"] },
  ],
  related: [{ label: "John Smith", score: 0.97, evidence: ["author of “Budget 2005 (final)”"] }],
};
const llm = (summary: string) =>
  ({
    model: "gpt-test",
    complete: async () => ({ value: { summary }, hit: false, latencyMs: 1 }),
  }) as unknown as OpenAiJson;

describe("case summaries", () => {
  it("templates say what was found, or that nothing was", () => {
    expect(templateCaseSummary(leak)).toBe(
      "The most likely source of “Budget 2005” is “Budget 2005 (final)” (score 97%: identical content (same SHA-256)). The strongest lead is John Smith (score 97%: author of “Budget 2005 (final)”). 1 other file is a possible source.",
    );
    expect(templateCaseSummary({ ...leak, leads: [] })).toMatch(
      /No file in the collection resembles/,
    );
    expect(templateCaseSummary({ scenario: "author", subject: "X", leads: [] })).toMatch(
      /No person/,
    );
    expect(
      templateCaseSummary({
        scenario: "footprint",
        subject: "Jane Doe",
        leads: [],
        counts: { files: 4 },
      }),
    ).toBe("Jane Doe appears in 4 files.");
    expect(
      templateCaseSummary({
        scenario: "tampering",
        subject: "the collection",
        leads: [{ label: "F", score: 0.7, evidence: ["older than its software"] }],
      }),
    ).toMatch(/1 file in the collection/);
  });
  it("keeps a grounded AI summary, accepting scores written as percentages", async () => {
    const r = await summarizeCase(
      leak,
      llm("“Budget 2005 (final)” is identical to the leaked file (97%); John Smith wrote it."),
    );
    expect(r).toMatchObject({ source: "gpt-test", grounded: true });
  });
  it("accepts scores written as percentages with one decimal (regression: v1.2 benchmark)", async () => {
    const facts: CaseFacts = {
      ...leak,
      leads: [{ label: "Budget 2005 (final)", score: 0.885, evidence: ["title matches"] }],
      related: [
        { label: "John Smith", score: 0.708, evidence: ["author of “Budget 2005 (final)”"] },
        { label: "Jane Doe", score: 0.75, evidence: ["last editor of “Budget 2005 (final)”"] },
      ],
    };
    const ok = await summarizeCase(
      facts,
      llm(
        "“Budget 2005 (final)” scores 88.5%, John Smith 70.8% and Jane Doe 75.0% (about 89%, 71% and 75%).",
      ),
    );
    expect(ok).toMatchObject({ grounded: true, source: "gpt-test" });
    const bad = await summarizeCase(facts, llm("“Budget 2005 (final)” scores 88.4%."));
    expect(bad).toMatchObject({ grounded: false, unsupported: ["88.4"] });
  });
  it("replaces a summary with invented names or numbers", async () => {
    const r = await summarizeCase(leak, llm("Mary Jones leaked 12 files."));
    expect(r.source).toBe("template");
    expect(r.unsupported).toEqual(expect.arrayContaining(["Mary Jones", "12"]));
  });
  it("does not call the model when there is nothing to summarise", async () => {
    const r = await summarizeCase({ ...leak, leads: [] }, llm("should not be used"));
    expect(r.source).toBe("template");
  });
});
