# Agent skills

Skills are folders of instructions (`SKILL.md` plus optional references) that a coding agent loads when a task
matches the skill's description. They teach the agent how *this* project does things, so a fresh agent behaves
like a team member instead of guessing.

All skills live in `.claude/skills/`, which Claude Code reads. `.agents/skills` is a link to the same folder,
for agents that use the cross-agent location. `AGENTS.md` §9 is the index. `scripts/repo/skills.test.ts`
checks that:
- every skill is well-formed;
- every project skill is indexed;
- every third-party skill is pinned and listed here;
- the branch rule in the docs matches the one CI enforces.

## Project skills (written for Shadowgraph)

| Skill | Teaches |
|---|---|
| `shadowgraph-pipeline` | stages, commands, idempotency, replay cache, checks after a change |
| `add-link-rule` | hub-node invariants, evidence JSON, generic filter, tests and ablation for a new edge type |
| `jev-questions` | where Jev wording lives, prompt versions, threshold boundary tests, dev-only tuning, re-recording |
| `nl2sql-safety` | the five safety layers, what may never be widened, validator and role tests, NL→SQL evaluation |
| `testing` | which test goes where (unit, property, integration, component, e2e + axe), and the tests-required rule |
| `run-evaluations` | commands, adding a benchmark, pre-registration and post-hoc labelling, statistics helpers, reporting |
| `ai-assisted-annotation` | disclosed protocol: two independent AI annotators, κ, verification sheets, human verification |
| `simulated-users` | agent personas over the UI, logging, scoring, and why they are never mixed with human data |
| `ui-components` | layout, operator-friendly rules, accessibility, theme tokens, component and e2e tests |
| `investigation-scenario` | layers of a playbook, browser-only file reading, scoring tests, benchmarks |
| `deploy` | Supabase migrations with RLS, advisors, Vercel variables, production verification |
| `git-workflow` | agent branch prefix rule, Conventional Commits, PR template, CI, merge |
| `release-and-adr` | semantic versions, release notes sections, release workflow, ADR template |

## Third-party skills (pinned in `skills-lock.json`)

Policy:
- Install only skills published by the library's maintainer, or a member of its core team.
- Read every file before committing it: skills run with the agent's permissions.
- Restore or update with `npx skills experimental_install` and `npx skills update`.

| Skill | Source | Why it is here |
|---|---|---|
| `modern-web-guidance` | GoogleChrome/modern-web-guidance | Current platform patterns (dialogs, popovers, view transitions, container queries, dark mode, accessibility). Run `npx -y modern-web-guidance@latest search "<pattern>"` before writing UI. |
| `typesafe-ai` | typesafe-ai/skills | How to write TypeSafe Jev questions; the project's `jev-questions` skill builds on it. |
| `shadcn` | shadcn-ui/ui | Adding, composing and theming shadcn/ui components. |
| `vercel-react-best-practices` | vercel-labs/agent-skills | React / Next.js performance rules (waterfalls, bundle size, server components). |
| `vercel-react-view-transitions` | vercel-labs/agent-skills | Page transitions with React's View Transition API in Next.js. |
| `web-design-guidelines` | vercel-labs/agent-skills | UI review against the Web Interface Guidelines (accessibility, UX). |
| `supabase` | supabase/agent-skills | Supabase products, RLS, migrations and debugging. |
| `supabase-postgres-best-practices` | supabase/agent-skills | Schema, indexes, RLS policies and query performance for PostgreSQL. |
| `playwright-cli` | microsoft/playwright-cli | Driving a browser and working with Playwright tests. In the cloud sandbox, use the preinstalled Playwright (`pnpm e2e`); do not install browsers. |
| `vitest` | antfu/skills | Vitest API, mocking, coverage and filtering. Anthony Fu is on the Vitest core team. |
| `openai-docs` | openai/skills | Current OpenAI API documentation and model guidance. Its helper scripts fetch only from developers.openai.com. |

The TypeSafe skill was also installed as a Claude Code plugin at the start of the project
(`claude plugin install typesafe@typesafe-ai`), as TypeSafe's documentation recommends.

## Library check (every dependency was checked for a published skill)

| Library | Skill published by maintainer? | Action |
|---|---|---|
| Next.js / React | Vercel skills | installed (3) |
| shadcn/ui (Radix) | yes | installed |
| Supabase / PostgreSQL | yes | installed (2) |
| TypeSafe Jev SDK | yes | installed |
| OpenAI SDK | yes | installed `openai-docs` |
| Playwright | yes (Microsoft) | installed `playwright-cli` |
| Vitest | core-team member | installed `vitest` |
| Tailwind CSS | none from Tailwind Labs (only community) | not installed; the `shadcn` and `modern-web-guidance` skills cover usage |
| Sigma.js / graphology | none from the maintainers (community skills under 200 installs) | not installed; usage documented in the `ui-components` skill and code comments |
| Recharts | none from the maintainers | not installed |
| zod, pino, postgres.js, fast-check, exiftool-vendored, libpg-query, cmdk, next-themes, sonner, lucide, geist, radix-ui, Testing Library, axe-core, exifr, pdf-lib, JSZip | none from the maintainers | not installed |

Registry searched with `npx skills find <library>` (skills.sh) on 2 Dec 2026.
