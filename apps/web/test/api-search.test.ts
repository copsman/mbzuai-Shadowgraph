import { beforeEach, describe, expect, it, vi } from "vitest";

const quickSearch = vi.fn();
vi.mock("@sg/db", () => ({ quickSearch: (...a: unknown[]) => quickSearch(...a) }));
vi.mock("@/lib/server", () => ({
  db: () => "sql",
  requestContext: async () => ({ log: { error: vi.fn() } }),
}));

import { GET } from "@/app/api/search/route";

beforeEach(() => quickSearch.mockReset());

describe("GET /api/search (command palette)", () => {
  it("returns files and people for the trimmed query", async () => {
    quickSearch.mockResolvedValue({ files: [{ id: 1 }], people: [] });
    const res = await GET(new Request("http://x/api/search?q=%20water%20&limit=3"));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ files: [{ id: 1 }], people: [] });
    expect(quickSearch).toHaveBeenCalledWith("sql", "water", 3);
  });
  it("rejects out-of-range limits and over-long queries", async () => {
    expect((await GET(new Request("http://x/api/search?q=a&limit=999"))).status).toBe(400);
    expect((await GET(new Request(`http://x/api/search?q=${"a".repeat(101)}`))).status).toBe(400);
    expect(quickSearch).not.toHaveBeenCalled();
  });
  it("hides database errors behind a 500", async () => {
    quickSearch.mockRejectedValue(new Error("db down"));
    const res = await GET(new Request("http://x/api/search?q=water"));
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ error: "search failed" });
  });
});
