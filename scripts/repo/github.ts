/** Minimal GitHub REST client for the repository workflows (uses GITHUB_TOKEN; no GraphQL). */
export interface Label {
  name: string;
}
export interface Milestone {
  number: number;
  title: string;
  state: "open" | "closed";
  due_on: string | null;
  description: string | null;
  open_issues: number;
  closed_issues: number;
}
export interface Issue {
  number: number;
  title: string;
  state: "open" | "closed";
  labels: Label[];
  milestone: Milestone | null;
  closed_at: string | null;
  html_url: string;
  pull_request?: unknown;
  body?: string | null;
}

export function client(token = process.env.GITHUB_TOKEN, repo = process.env.GITHUB_REPOSITORY) {
  if (!token || !repo) throw new Error("GITHUB_TOKEN and GITHUB_REPOSITORY are required");
  const base = `https://api.github.com/repos/${repo}`;
  async function call<T>(method: string, path: string, body?: unknown): Promise<T> {
    const res = await fetch(path.startsWith("http") ? path : `${base}${path}`, {
      method,
      headers: {
        authorization: `Bearer ${token}`,
        accept: "application/vnd.github+json",
        "x-github-api-version": "2022-11-28",
        ...(body ? { "content-type": "application/json" } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    if (!res.ok) throw new Error(`${method} ${path} → ${res.status} ${await res.text()}`);
    return (res.status === 204 ? undefined : await res.json()) as T;
  }
  async function all<T>(path: string): Promise<T[]> {
    const out: T[] = [];
    for (let page = 1; page < 50; page++) {
      const sep = path.includes("?") ? "&" : "?";
      const batch = await call<T[]>("GET", `${path}${sep}per_page=100&page=${page}`);
      out.push(...batch);
      if (batch.length < 100) break;
    }
    return out;
  }
  return { call, all, repo };
}
