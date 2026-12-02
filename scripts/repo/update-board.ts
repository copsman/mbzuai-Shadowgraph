/** Regenerates the Roadmap & Kanban issue and keeps status labels consistent. Run by .github/workflows/board.yml. */
import { renderBoard, statusLabelFix } from "./board";
import { client, type Issue, type Milestone } from "./github";

const gh = client();
const issues = await gh.all<Issue>("/issues?state=all");
const milestones = await gh.all<Milestone>("/milestones?state=all");

for (const i of issues.filter((x) => !x.pull_request)) {
  const fix = statusLabelFix(i);
  if (!fix || i.labels.some((l) => l.name === "board")) continue;
  for (const r of fix.remove)
    await gh.call("DELETE", `/issues/${i.number}/labels/${encodeURIComponent(r)}`);
  await gh.call("POST", `/issues/${i.number}/labels`, { labels: [fix.add] });
  i.labels = [...i.labels.filter((l) => !fix.remove.includes(l.name)), { name: fix.add }];
  console.log(`#${i.number}: ${fix.remove.join(",") || "—"} → ${fix.add}`);
}

const body = renderBoard(issues, milestones, new Date());
const board = issues.find((i) => i.state === "open" && i.labels.some((l) => l.name === "board"));
if (board) {
  await gh.call("PATCH", `/issues/${board.number}`, { body });
  console.log(`updated board issue #${board.number}`);
} else {
  const created = await gh.call<Issue>("POST", "/issues", {
    title: "📋 Roadmap & Kanban (auto-updated)",
    body,
    labels: ["board"],
  });
  console.log(`created board issue #${created.number}`);
}
