---
name: git-workflow
description: Branch, commit, open pull requests, wait for CI and merge in this repository following its conventions — agent branches must be named <agent>/<type>/<topic> (e.g. claude/feat/graph-workspace) so humans can tell agent work apart, Conventional Commits, PR template, required tests. Use before creating any branch, commit or pull request.
---

# Git workflow for agents

## 1. Branch (enforced)

```bash
git fetch origin main && git checkout -b <agent>/<type>/<topic> origin/main
# e.g. claude/feat/link-analysis-workspace, codex/fix/session-chain, claude/release/v1.1.0
```

- `<agent>` is your own name (`claude`, `codex`, `copilot`, `cursor`, `gemini`, `devin`).
- `<type>`: feat, fix, docs, chore, refactor, test, eval, ci, perf, release.
- `<topic>`: kebab-case.
- **Why:** people see at a glance which branches, PRs and releases came from an AI agent. The Conventions check
  labels the PR `author:agent` + `agent:<name>`.
- People's branches have no agent prefix (`feat/…` or `<user>/feat/…`). Never use a person's prefix as an
  agent, or an agent's prefix as a person.
- A random harness branch name (`claude/sleepy-shannon-u9hevb`) fails the check: create a proper one.

## 2. Commit

- Conventional Commits: `feat(graph): path finding between two entities`.
- Small commits; `pnpm check` before each.
- Keep your agent's `Co-Authored-By:` trailer.
- Never commit `.env`, `.data/`, or files with secrets.

## 3. Push

`git push -u origin <branch>`. The `pre-push` hook runs `pnpm check` plus the branch and tests rules. Never
use `--no-verify`.

## 4. Pull request

- Title: Conventional Commit. Body: `.github/pull_request_template.md`.
- Link the issue with `Closes #n`; the board moves it to *In review*.
- List the tests you added, the evaluation impact, and the agent disclosure.

```bash
gh api repos/copsman/mbzuai-Shadowgraph/pulls -f title="feat(graph): …" -f head=<branch> -f base=main -F body=@pr.md
```

## 5. CI, then merge

```bash
gh api repos/copsman/mbzuai-Shadowgraph/commits/<head-sha>/check-runs --jq '.check_runs[] | "\(.name) \(.status) \(.conclusion)"'
gh api -X PUT repos/copsman/mbzuai-Shadowgraph/pulls/<n>/merge -f merge_method=merge
```

- Required checks: `test` (CI) and `conventions`.
- On a failure, read the job log, fix the cause and push again. Never skip, disable or weaken a test to get
  green.
- Merge only when every check is green. Keep the branch after merging.
- Never force-push a shared branch or rewrite `main`.
