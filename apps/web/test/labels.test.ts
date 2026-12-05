import { describe, expect, it } from "vitest";
import { cssColorToHex, themeColors, toHex } from "@/lib/colors";
import {
  FLAG_INFO,
  GENERIC_TEXT,
  explanationNote,
  flagLabel,
  fmtDate,
  humanize,
  linkLabel,
  modelLabel,
} from "@/lib/labels";

describe("labels", () => {
  it("names every consistency flag the pipeline produces", () => {
    for (const rule of [
      "modified_before_created",
      "date_after_collection",
      "created_before_software_release",
    ]) {
      expect(FLAG_INFO[rule]?.description.length).toBeGreaterThan(20);
      expect(flagLabel(rule)).not.toContain("_");
    }
    expect(flagLabel("new_rule")).toBe("New rule");
  });
  it("labels link rules in plain words", () => {
    expect(linkLabel("created_near")).toBe("same work session");
    expect(linkLabel("duplicate_of")).toBe("exact duplicate");
    expect(linkLabel("some_rule")).toBe("Some rule");
  });
  it("humanizes identifiers", () => {
    expect(humanize("last_modified_by")).toBe("Last modified by");
    expect(humanize("")).toBe("");
  });
  it("formats dates in UTC and handles missing values", () => {
    expect(fmtDate("2004-03-01T10:20:30Z")).toBe("2004-03-01 10:20");
    expect(fmtDate(new Date("2004-03-01T10:20:30Z"), false)).toBe("2004-03-01");
    expect(fmtDate(null)).toBe("—");
    expect(fmtDate("not a date")).toBe("—");
  });
});

describe("theme colours for canvas renderers", () => {
  it("formats rgb as hex with clamping", () => {
    expect(toHex(255, 0, 16)).toBe("#ff0010");
    expect(toHex(300, -5, 7.6)).toBe("#ff0008");
  });
  it("falls back when no canvas is available (jsdom, server)", () => {
    expect(cssColorToHex("oklch(0.5 0.2 268)", "#123456")).toBe("#123456");
    expect(themeColors({ a: "--missing" }, "#000000")).toEqual({ a: "#000000" });
  });
});

describe("noun (#62: '1 files')", () => {
  it("uses the singular for exactly one", async () => {
    const { noun } = await import("@/lib/labels");
    expect(`1 ${noun(1, "file")}`).toBe("1 file");
    expect(`0 ${noun(0, "file")}`).toBe("0 files");
    expect(`2 ${noun(2, "person", "people")}`).toBe("2 people");
    expect(`1 ${noun(1, "person", "people")}`).toBe("1 person");
  });
});

describe("modelLabel (#62: model ids read as jargon)", () => {
  it("names the decision model in words", () => {
    expect(modelLabel("jev-1.14.0+v2")).toBe("TypeSafe Jev 1.14.0 with identity rules v2");
    expect(modelLabel("jev-1.14.0")).toBe("TypeSafe Jev 1.14.0");
    expect(modelLabel("gpt-5.4-mini-2026-03-17")).toBe("OpenAI GPT (gpt-5.4-mini-2026-03-17)");
    expect(modelLabel(null)).toBe("not decided");
    expect(modelLabel("  ")).toBe("not decided");
    expect(modelLabel("rules")).toBe("rules");
  });
  it("explains generic values in plain words", () => {
    expect(GENERIC_TEXT).toMatch(/not used to link files/);
  });
});

describe("explanationNote", () => {
  it("says when the template wrote an explanation, and names the model otherwise", () => {
    expect(explanationNote("template")).toBe(
      "written from the evidence fields by a fixed template",
    );
    expect(explanationNote("template-fallback")).toBe(
      "written from the evidence fields by a fixed template",
    );
    expect(explanationNote("gpt-test")).toBe(
      "written by OpenAI GPT (gpt-test) and checked against the evidence",
    );
    expect(explanationNote(null)).toBe("AI, checked against the evidence");
  });
});
