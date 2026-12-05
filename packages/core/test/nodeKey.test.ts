import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { DrawnNodeKey, NODE_TYPES, NodeKey, isNodeKey, parseNodeKey } from "../src";

describe("NodeKey", () => {
  it.each(["file:1", "person:42", "identity:7", "software:0", "device:123456"])(
    "accepts %s",
    (k) => {
      expect(NodeKey.safeParse(k).success).toBe(true);
      expect(isNodeKey(k)).toBe(true);
    },
  );
  it.each([
    "",
    "file",
    "file:",
    "file:-1",
    "file:1.5",
    "file:1 ",
    " file:1",
    "File:1",
    "files:1",
    "hub:1",
    "file:1,person:2",
    "file:1;drop table files",
    "file:１",
  ])("rejects %j", (k) => {
    expect(NodeKey.safeParse(k).success).toBe(false);
    expect(isNodeKey(k)).toBe(false);
    expect(parseNodeKey(k)).toBeNull();
  });
  it("is not fooled by non-strings", () => {
    expect(isNodeKey(1)).toBe(false);
    expect(isNodeKey(null)).toBe(false);
    expect(NodeKey.safeParse(42).success).toBe(false);
  });
});

describe("DrawnNodeKey", () => {
  it("accepts the types drawn in a graph and rejects identities", () => {
    for (const k of ["file:1", "person:2", "software:3", "device:4"])
      expect(DrawnNodeKey.safeParse(k).success).toBe(true);
    expect(DrawnNodeKey.safeParse("identity:1").success).toBe(false);
    expect(DrawnNodeKey.safeParse("nope:1").success).toBe(false);
  });
});

describe("parseNodeKey", () => {
  it("splits a key into its type and numeric id", () => {
    expect(parseNodeKey("identity:12")).toEqual({ type: "identity", id: 12 });
    expect(parseNodeKey("file:007")).toEqual({ type: "file", id: 7 });
  });
  it("round-trips every type and id (property)", () => {
    fc.assert(
      fc.property(fc.constantFrom(...NODE_TYPES), fc.nat(), (type, id) => {
        const key = `${type}:${id}`;
        expect(NodeKey.parse(key)).toBe(key);
        expect(parseNodeKey(key)).toEqual({ type, id });
      }),
    );
  });
});
