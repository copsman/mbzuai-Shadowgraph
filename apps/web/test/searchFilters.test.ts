import { describe, expect, it } from "vitest";
import { yearRange, yearRangeText } from "@/lib/searchFilters";

describe("yearRange (#63)", () => {
  it("reads an inclusive year range from the form", () => {
    expect(yearRange("2004", "2006")).toEqual({ createdFrom: 2004, createdTo: 2006 });
    expect(yearRange("2004", undefined)).toEqual({ createdFrom: 2004 });
    expect(yearRange(undefined, " 2006 ")).toEqual({ createdTo: 2006 });
    expect(yearRange(undefined, undefined)).toEqual({});
  });
  it("puts a reversed range in order", () => {
    expect(yearRange("2006", "2004")).toEqual({ createdFrom: 2004, createdTo: 2006 });
  });
  it("ignores values that are not plausible years", () => {
    expect(yearRange("1979", "2031")).toEqual({});
    expect(yearRange("04", "2004.5")).toEqual({});
    expect(yearRange("abcd", "")).toEqual({});
    expect(yearRange("2004'; drop table files;--", "2005")).toEqual({ createdTo: 2005 });
  });
});

describe("yearRangeText", () => {
  it("describes the range next to the result count", () => {
    expect(yearRangeText({ createdFrom: 2004, createdTo: 2004 })).toBe(" created in 2004");
    expect(yearRangeText({ createdFrom: 2004, createdTo: 2006 })).toBe(" created 2004–2006");
    expect(yearRangeText({ createdFrom: 2004 })).toBe(" created in or after 2004");
    expect(yearRangeText({ createdTo: 2006 })).toBe(" created in or before 2006");
    expect(yearRangeText({})).toBe("");
  });
});
