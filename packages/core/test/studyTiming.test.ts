import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { isGiveUp, sessionTiming, type StudyEvent } from "../src/study";

const at = (s: number) => new Date(Date.UTC(2026, 11, 4, 21, 0, 0) + s * 1000).toISOString();
const ev = (
  p: string,
  condition: string,
  start: number,
  end: number | null,
  answer = "000001.pdf",
): StudyEvent => ({
  participant_code: p,
  condition,
  started_at: at(start),
  finished_at: end === null ? null : at(end),
  answer,
});

describe("isGiveUp", () => {
  // "I dont know.." (P5) was missed while only one closing full stop was allowed
  it.each([
    "I don't know",
    "i dont know.",
    " I do not know ",
    "I DON'T KNOW",
    "I dont know..",
    "i don't know?!",
  ])("counts %j", (a) => expect(isGiveUp(a)).toBe(true));
  it.each(["000001.pdf", "I don't know, maybe 000001.pdf", "", null])("does not count %j", (a) =>
    expect(isGiveUp(a)).toBe(false),
  );
});

describe("sessionTiming", () => {
  it("measures each session's span, the pause between tool blocks and the time before each give-up", () => {
    const events = [
      // P1: spreadsheet block 0–100 s, pause 40 s, Shadowgraph block 140–300 s
      ev("P1", "spreadsheet", 0, 5, "I don't know"),
      ev("P1", "spreadsheet", 10, 100),
      ev("P1", "shadowgraph", 140, 200),
      ev("P1", "shadowgraph", 210, 300),
      // P2: Shadowgraph first, pause 150 s; an unfinished task is ignored
      ev("P2", "shadowgraph", 1000, 1100),
      ev("P2", "spreadsheet", 1250, 1280, "i do not know"),
      ev("P2", "spreadsheet", 1300, 1360),
      ev("P2", "spreadsheet", 1400, null),
    ];
    const t = sessionTiming(events);
    expect(t.session_minutes).toEqual({ min: 5, max: 6 });
    expect(t.block_gap_seconds).toEqual({ min: 40, max: 150 });
    expect(t.give_up_seconds.spreadsheet).toEqual({ n: 2, median: 17.5, values: [5, 30] });
    expect(t.give_up_seconds.shadowgraph).toEqual({ n: 0, median: null, values: [] });
  });

  it("is empty for no finished tasks", () => {
    expect(sessionTiming([ev("P1", "spreadsheet", 0, null)])).toEqual({
      session_minutes: null,
      block_gap_seconds: null,
      give_up_seconds: {},
    });
  });

  it("does not depend on the order of the events (property)", () => {
    const events = [
      ev("P1", "spreadsheet", 0, 5, "I don't know"),
      ev("P1", "spreadsheet", 10, 100),
      ev("P1", "shadowgraph", 140, 200),
      ev("P2", "shadowgraph", 0, 30),
      ev("P2", "spreadsheet", 90, 95, "I don't know"),
    ];
    const expected = sessionTiming(events);
    fc.assert(
      fc.property(
        fc.shuffledSubarray(events, { minLength: events.length, maxLength: events.length }),
        (xs) => {
          expect(sessionTiming(xs)).toEqual(expected);
        },
      ),
    );
  });
});
