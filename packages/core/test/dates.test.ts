import { describe, expect, it } from "vitest";
import fc from "fast-check";
import { minutesBetween, parseExifDate } from "../src/dates";

describe("parseExifDate", () => {
  it("parses ExifTool dates with and without zones", () => {
    expect(parseExifDate("2005:08:25 20:50:00")).toBe("2005-08-25T20:50:00.000Z");
    expect(parseExifDate("2002:04:25 14:14:17-03:00")).toBe("2002-04-25T17:14:17.000Z");
    expect(parseExifDate("2002:04:25 13:02:24Z")).toBe("2002-04-25T13:02:24.000Z");
    expect(parseExifDate({ rawValue: "2004:01:06 16:48:34" })).toBe("2004-01-06T16:48:34.000Z");
    expect(parseExifDate("2004:01:06")).toBe("2004-01-06T00:00:00.000Z");
  });
  it("rejects empty, zero and implausible dates", () => {
    for (const v of [
      null,
      undefined,
      "",
      "0000:00:00 00:00:00",
      "1601:01:01 00:00:00",
      "2099:01:01 00:00:00",
      "garbage",
      42,
    ])
      expect(parseExifDate(v)).toBeNull();
    expect(parseExifDate("2005:02:31 10:00:00")).toBeNull();
  });
  it("round-trips any valid timestamp (property)", () => {
    fc.assert(
      fc.property(
        fc.date({ min: new Date("1981-01-01"), max: new Date("2029-12-31"), noInvalidDate: true }),
        (d) => {
          const iso = new Date(Math.floor(d.getTime() / 1000) * 1000).toISOString();
          const exif = iso.slice(0, 19).replace(/-/g, ":").replace("T", " ") + "Z";
          expect(parseExifDate(exif)).toBe(iso);
        },
      ),
    );
  });
  it("computes minute gaps symmetrically", () => {
    expect(minutesBetween("2005-01-01T10:00:00Z", "2005-01-01T10:09:30Z")).toBe(9.5);
    expect(minutesBetween("2005-01-01T10:09:30Z", "2005-01-01T10:00:00Z")).toBe(9.5);
  });
});
