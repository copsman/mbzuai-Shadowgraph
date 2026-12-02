/**
 * Release notes live in docs/releases/vX.Y.Z.md with front matter:
 *   ---
 *   tag: v1.1.0
 *   target: <commit sha> | HEAD        (HEAD = the main commit the workflow runs on)
 *   title: v1.1.0 — short name
 *   date: 2026-12-03
 *   ---
 * The release workflow publishes every note whose tag has no release yet (pure helpers; tested).
 */
export interface ReleaseNote {
  tag: string;
  target: string;
  title: string;
  date?: string;
  prerelease: boolean;
  body: string;
}

export function parseReleaseNote(text: string, file = "note"): ReleaseNote {
  const m = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/.exec(text);
  if (!m) throw new Error(`${file}: missing front matter`);
  const meta: Record<string, string> = {};
  for (const line of m[1]!.split(/\r?\n/)) {
    const kv = /^([a-z_]+):\s*(.*)$/.exec(line.trim());
    if (kv) meta[kv[1]!] = kv[2]!.replace(/^["']|["']$/g, "");
  }
  const tag = meta.tag ?? "";
  if (!/^v\d+\.\d+\.\d+(-[0-9a-z.]+)?$/.test(tag))
    throw new Error(`${file}: tag "${tag}" is not vX.Y.Z`);
  const target = meta.target ?? "HEAD";
  if (target !== "HEAD" && !/^[0-9a-f]{7,40}$/.test(target))
    throw new Error(`${file}: bad target "${target}"`);
  return {
    tag,
    target,
    title: meta.title || tag,
    date: meta.date,
    prerelease: meta.prerelease === "true" || tag.includes("-"),
    body: m[2]!.trim() + "\n",
  };
}

export function compareSemver(a: string, b: string): number {
  const parse = (v: string) => {
    const [core, pre] = v.replace(/^v/, "").split("-", 2);
    return { nums: core!.split(".").map(Number), pre };
  };
  const x = parse(a);
  const y = parse(b);
  for (let i = 0; i < 3; i++) {
    const d = (x.nums[i] ?? 0) - (y.nums[i] ?? 0);
    if (d) return d;
  }
  if (x.pre === y.pre) return 0;
  if (!x.pre) return 1;
  if (!y.pre) return -1;
  return x.pre.localeCompare(y.pre);
}

/** Releases to create, oldest first; `latest` marks the highest stable version overall. */
export function planReleases(
  notes: ReleaseNote[],
  existingTags: string[],
  headSha: string,
): (ReleaseNote & { commit: string; latest: boolean })[] {
  const tags = new Set(notes.map((n) => n.tag));
  if (tags.size !== notes.length) throw new Error("duplicate tag in docs/releases");
  const stable = [...notes.map((n) => n.tag), ...existingTags]
    .filter((t) => !t.includes("-"))
    .sort(compareSemver);
  const highest = stable[stable.length - 1];
  return notes
    .filter((n) => !existingTags.includes(n.tag))
    .sort((a, b) => compareSemver(a.tag, b.tag))
    .map((n) => ({
      ...n,
      commit: n.target === "HEAD" ? headSha : n.target,
      latest: n.tag === highest && !n.prerelease,
    }));
}

const SECTION: Record<string, string> = {
  feat: "✨ New",
  perf: "🔧 Improved",
  refactor: "🔧 Improved",
  fix: "🐛 Fixed",
  eval: "📊 Evaluation",
  test: "🧪 Tests",
  docs: "📝 Docs",
  ci: "⚙️ Tooling",
  chore: "⚙️ Tooling",
  build: "⚙️ Tooling",
};

/** Draft release-note sections from merged PR titles ("feat(web): …" → ✨ New). */
export function draftSections(
  pulls: { number: number; title: string; labels?: string[] }[],
): string {
  const groups = new Map<string, string[]>();
  for (const p of pulls) {
    const m = /^(\w+)(\([^)]*\))?!?:\s*(.+)$/.exec(p.title);
    const type = m?.[1] ?? "chore";
    const heading = (p.labels ?? []).includes("security")
      ? "🔒 Security"
      : (SECTION[type] ?? "⚙️ Tooling");
    const who = (p.labels ?? []).find((l) => l.startsWith("agent:"));
    const text = `- ${m?.[3] ?? p.title} (#${p.number})${who ? ` — 🤖 ${who.slice(6)}` : ""}`;
    groups.set(heading, [...(groups.get(heading) ?? []), text]);
  }
  const order = [
    "✨ New",
    "🔧 Improved",
    "🐛 Fixed",
    "🔒 Security",
    "📊 Evaluation",
    "🧪 Tests",
    "📝 Docs",
    "⚙️ Tooling",
  ];
  return order
    .filter((h) => groups.has(h))
    .map((h) => `### ${h}\n${groups.get(h)!.join("\n")}`)
    .join("\n\n");
}
