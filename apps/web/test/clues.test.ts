import { beforeEach, describe, expect, it, vi } from "vitest";
import { cluesFromFile } from "@/lib/clues";

const db = { leakInputFromFile: vi.fn() };
vi.mock("@sg/db", () => db);
vi.mock("@/lib/server", () => ({ db: () => "sql" }));
const route = await import("@/app/api/scenarios/clues/route");

describe("cluesFromFile (#66)", () => {
  it("formats a file's values the way the clue fields take them", () => {
    expect(
      cluesFromFile({
        title: " Budget 2004 ",
        author: "Smith, John",
        last_modified_by: null,
        company: "EPA",
        software: undefined,
        created_at: "2004-03-01T10:05:00.000Z",
      }),
    ).toEqual({
      title: "Budget 2004",
      author: "Smith, John",
      last_modified_by: "",
      company: "EPA",
      software: "",
      created_at: "2004-03-01 10:05",
    });
    expect(cluesFromFile({}).created_at).toBe("");
  });
});

describe("GET /api/scenarios/clues", () => {
  beforeEach(() => db.leakInputFromFile.mockReset());
  it("returns the values the leak trace would use for empty fields", async () => {
    db.leakInputFromFile.mockResolvedValue({
      file_id: 713,
      file_name: "x.ppt",
      title: "T",
      author: "A",
      created_at: null,
    });
    const r = await route.GET(new Request("http://x/api/scenarios/clues?file=713"));
    expect(db.leakInputFromFile).toHaveBeenCalledWith("sql", 713);
    expect(await r.json()).toEqual({
      title: "T",
      author: "A",
      last_modified_by: "",
      company: "",
      software: "",
      created_at: "",
    });
  });
  it("rejects a bad id and reports a missing file", async () => {
    expect((await route.GET(new Request("http://x/api/scenarios/clues?file=abc"))).status).toBe(
      400,
    );
    expect((await route.GET(new Request("http://x/api/scenarios/clues?file=-1"))).status).toBe(400);
    expect(db.leakInputFromFile).not.toHaveBeenCalled();
    db.leakInputFromFile.mockResolvedValue(null);
    expect((await route.GET(new Request("http://x/api/scenarios/clues?file=99"))).status).toBe(404);
  });
});
