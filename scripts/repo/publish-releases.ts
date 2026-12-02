/**
 * Publishes GitHub releases (and their tags) for docs/releases/*.md that have none yet.
 * Run by .github/workflows/release.yml on main; `--dry-run` prints the plan.
 * `--draft <sinceTag>` prints draft sections from PRs merged into main after that tag.
 */
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { client } from "./github";
import { draftSections, parseReleaseNote, planReleases } from "./release";

const gh = client();
const args = process.argv.slice(2);

if (args[0] === "--draft") {
  const since = args[1];
  const rel = since
    ? await gh.call<{ created_at: string }>("GET", `/releases/tags/${since}`)
    : null;
  const pulls = (
    await gh.all<{
      number: number;
      title: string;
      merged_at: string | null;
      labels: { name: string }[];
    }>("/pulls?state=closed&base=main")
  ).filter((p) => p.merged_at && (!rel || p.merged_at > rel.created_at));
  console.log(draftSections(pulls.map((p) => ({ ...p, labels: p.labels.map((l) => l.name) }))));
} else {
  const dir = path.resolve("docs/releases");
  const notes = readdirSync(dir)
    .filter((f) => /^v\d.*\.md$/.test(f))
    .map((f) => parseReleaseNote(readFileSync(path.join(dir, f), "utf8"), f));
  const existing = (await gh.all<{ tag_name: string }>("/releases")).map((r) => r.tag_name);
  const plan = planReleases(notes, existing, process.env.GITHUB_SHA ?? "HEAD");
  for (const r of plan) {
    console.log(
      `${args.includes("--dry-run") ? "[dry-run] " : ""}${r.tag} @ ${r.commit}${r.latest ? " (latest)" : ""}`,
    );
    if (args.includes("--dry-run")) continue;
    await gh.call("POST", "/releases", {
      tag_name: r.tag,
      target_commitish: r.commit,
      name: r.title,
      body: r.body,
      prerelease: r.prerelease,
      make_latest: r.latest ? "true" : "false",
    });
  }
  if (!plan.length) console.log("nothing to publish");
}
