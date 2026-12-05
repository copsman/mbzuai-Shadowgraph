// @vitest-environment node
import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { middleware } from "@/middleware";
import {
  SESSION_COOKIE,
  authConfig,
  authMode,
  checkCredentials,
  createSession,
  verifySession,
} from "@/lib/session";

const SECRET = "s".repeat(32);
const KEYS = ["AUTH_MODE", "AUTH_USERS", "AUTH_SECRET"];
const saved = Object.fromEntries(KEYS.map((k) => [k, process.env[k]]));
beforeEach(() => {
  for (const k of KEYS) delete process.env[k];
});
afterEach(() => {
  for (const k of KEYS) {
    if (saved[k] === undefined) delete process.env[k];
    else process.env[k] = saved[k];
  }
});

const ready = { AUTH_USERS: "ann:pw", AUTH_SECRET: SECRET };

describe("authConfig: login fails closed", () => {
  it.each([
    [{ AUTH_MODE: "password", ...ready }, "password"],
    [{ ...ready }, "password"], // unset (regression: used to turn login off)
    [{ AUTH_MODE: "", ...ready }, "password"],
    [{ AUTH_MODE: "None", ...ready }, "password"],
    [{ AUTH_MODE: "off", ...ready }, "password"],
    [{ AUTH_MODE: "false", ...ready }, "password"],
    [{ AUTH_MODE: "passwd", ...ready }, "password"],
    [{ AUTH_MODE: "none" }, "none"],
    [{ AUTH_MODE: " none " }, "none"],
  ])("%j → %s", (env, mode) => {
    expect(authConfig(env).mode).toBe(mode);
  });

  it("raises no warning for a complete password setup or for AUTH_MODE=none", () => {
    expect(authConfig({ AUTH_MODE: "password", ...ready }).warnings).toEqual([]);
    expect(authConfig({ ...ready }).warnings).toEqual([]);
    expect(authConfig({ AUTH_MODE: "none" }).warnings).toEqual([]);
  });

  it("warns when password mode has no AUTH_USERS", () => {
    for (const users of [undefined, "", " , ", "no-colon", ":pw"]) {
      const { mode, warnings } = authConfig({
        AUTH_MODE: "password",
        AUTH_USERS: users,
        AUTH_SECRET: SECRET,
      });
      expect(mode).toBe("password");
      expect(warnings).toEqual([expect.stringMatching(/AUTH_USERS has no "user:password" entry/)]);
    }
    expect(authConfig({ AUTH_SECRET: SECRET }).warnings[0]).toMatch(/AUTH_MODE=unset/);
  });

  it("warns about an unknown AUTH_MODE and a short AUTH_SECRET", () => {
    const { warnings } = authConfig({ AUTH_MODE: "off", AUTH_USERS: "ann:pw" });
    expect(warnings).toEqual([
      expect.stringMatching(/AUTH_MODE="off" is neither "password" nor "none"; login stays on/),
      expect.stringMatching(/AUTH_SECRET is shorter than 32 characters/),
    ]);
  });
});

describe("authMode", () => {
  it("reads process.env and logs each problem once", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    process.env.AUTH_SECRET = SECRET;
    process.env.AUTH_MODE = "disabled";
    expect(authMode()).toBe("password");
    expect(authMode()).toBe("password");
    const messages = warn.mock.calls.map((c) => String(c[0]));
    expect(messages.filter((m) => m.includes('AUTH_MODE="disabled"'))).toHaveLength(1);
    expect(messages.filter((m) => m.includes("AUTH_USERS"))).toHaveLength(1);
    process.env.AUTH_MODE = "none";
    expect(authMode()).toBe("none");
  });
});

describe("sessions and credentials", () => {
  it("signs and verifies a session, and rejects a tampered or expired one", async () => {
    process.env.AUTH_SECRET = SECRET;
    const now = Date.UTC(2026, 11, 5);
    const token = await createSession("ann", now);
    expect(await verifySession(token, now)).toBe("ann");
    expect(await verifySession(`${token}x`, now)).toBeNull();
    expect(await verifySession(token, now + 9 * 3600_000)).toBeNull();
    expect(await verifySession(undefined, now)).toBeNull();
  });

  it("checks credentials against AUTH_USERS only", () => {
    process.env.AUTH_USERS = "ann:pw1, bob:p:w2";
    expect(checkCredentials("ann", "pw1")).toBe(true);
    expect(checkCredentials("bob", "p:w2")).toBe(true);
    expect(checkCredentials("ann", "pw2")).toBe(false);
    expect(checkCredentials("carl", "")).toBe(false);
    delete process.env.AUTH_USERS;
    expect(checkCredentials("ann", "pw1")).toBe(false);
  });
});

describe("middleware", () => {
  const visit = async (path: string, cookie?: string) =>
    middleware(
      new NextRequest(`http://localhost${path}`, {
        headers: cookie ? { cookie: `${SESSION_COOKIE}=${cookie}` } : {},
      }),
    );

  it("requires login when AUTH_MODE is unset (regression: it failed open)", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    process.env.AUTH_SECRET = SECRET;
    const page = await visit("/files/1");
    expect(page.status).toBe(307);
    expect(page.headers.get("location")).toBe("http://localhost/login?next=%2Ffiles%2F1");
    const api = await visit("/api/graph?node=file:1");
    expect(api.status).toBe(401);
    expect((await visit("/login")).headers.get("location")).toBeNull();
  });

  it("lets a signed-in user through and passes the user on", async () => {
    process.env.AUTH_MODE = "password";
    process.env.AUTH_SECRET = SECRET;
    process.env.AUTH_USERS = "ann:pw";
    const res = await visit("/files/1", await createSession("ann"));
    expect(res.status).toBe(200);
    expect(res.headers.get("x-middleware-request-x-sg-user")).toBe("ann");
  });

  it("allows every request with AUTH_MODE=none", async () => {
    process.env.AUTH_MODE = "none";
    const res = await visit("/files/1");
    expect(res.status).toBe(200);
    expect(res.headers.get("location")).toBeNull();
  });
});
