import type * as LibPgQuery from "libpg-query";
import { afterEach, describe, expect, it, vi } from "vitest";

// Regression test for #58. libpg-query starts loading its WASM build as soon as the module is imported. Vercel
// bundles that file only with /api/ask, so any page that imported @sg/ai (for example for a summary template)
// logged "ENOENT … libpg-query.wasm" in production. The parser must load only when a query is validated.

describe("SQL parser loading (#58)", () => {
  afterEach(() => {
    vi.doUnmock("libpg-query");
    vi.resetModules();
  });

  it("importing @sg/ai does not load the parser; validating loads it once", async () => {
    vi.resetModules();
    let loads = 0;
    vi.doMock("libpg-query", async () => {
      loads++;
      return await vi.importActual<typeof LibPgQuery>("libpg-query");
    });

    const ai = await import("../src/index");
    await import("../src/scenarios/summary");
    expect(loads).toBe(0);

    const { validateSql } = await import("../src/nl2sql/validator");
    expect((await validateSql("SELECT count(*) FROM v_files")).ok).toBe(true);
    expect((await validateSql("SELECT count(*) FROM v_files; DELETE FROM files")).ok).toBe(false);
    expect(loads).toBe(1);
    expect(typeof ai.templateCaseSummary).toBe("function");
  });

  it("reports a parser that cannot load as an error, not as invalid SQL", async () => {
    vi.resetModules();
    vi.doMock("libpg-query", () => {
      throw new Error("ENOENT libpg-query.wasm");
    });
    const { validateSql } = await import("../src/nl2sql/validator");
    // Rejects (Ask then shows an error) instead of resolving to { ok: false, reason: "syntax_error" }.
    await expect(validateSql("SELECT count(*) FROM v_files")).rejects.toThrow();
  });
});
