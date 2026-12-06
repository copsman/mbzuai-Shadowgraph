import { describe, expect, it } from "vitest";
import { pageParam, readParams } from "@/lib/params";

describe("readParams", () => {
  it("keeps the first value of a repeated key", () => {
    // `/search?q=a&q=b` made searchFiles throw "p.q?.trim is not a function"
    expect(readParams({ q: ["a", "b"], page: "2", type: undefined })).toEqual({
      q: "a",
      page: "2",
      type: undefined,
    });
  });
  it("reads an empty array as missing", () => {
    expect(readParams({ q: [] }).q).toBeUndefined();
  });
});

describe("pageParam", () => {
  it.each([
    ["3", 3],
    [undefined, 1],
    ["", 1],
    ["0", 1],
    ["-2", 1],
    ["abc", 1],
    // a fractional page gave OFFSET 15.000000000000002
    ["1.3", 1],
    ["1e400", 1],
  ])("%j -> %i", (value, page) => expect(pageParam(value)).toBe(page));
});
