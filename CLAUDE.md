@AGENTS.md

## Claude Code specifics

- Skills in `.claude/skills/` load automatically. Read the matching project skill (table in AGENTS.md §9) before a task. For any UI work, also run the `modern-web-guidance` search first.
- Use **plan mode** for multi-file features. Write the plan against the Definition of Done (AGENTS.md §5): name the tests you will add before writing code.
- Use **subagents** for independent work: wide code searches, a second-opinion review, AI annotators and simulated users. Subagent output used as evaluation data must be disclosed (AGENTS.md §7).
- Your branch prefix is `claude/`. A harness-generated name like `claude/<random-words>` is not acceptable for new work: run `git checkout -b claude/<type>/<topic>` first.
- The `pre-push` hook runs `pnpm check` and the branch and tests rules (`scripts/repo/check-local.ts`). Do not bypass it with `--no-verify`.
- GitHub: `gh api` REST only (GraphQL may be refused). CI status: `gh api repos/copsman/mbzuai-Shadowgraph/commits/<sha>/check-runs`.
- Keep the commit trailer `Co-Authored-By: Claude …` and end PR bodies with the Claude Code attribution line.
