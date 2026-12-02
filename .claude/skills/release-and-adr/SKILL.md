---
name: release-and-adr
description: Cut a Shadowgraph release (semantic version, release notes with New / Improved / Fixed / Security / Evaluation / Known issues / Agent notes, CHANGELOG, tag + GitHub release via the release workflow) or record an architecture decision (ADR). Use at the end of a milestone or after a significant design decision.
---

# Releases

1. Choose the version (SemVer):
   - `MAJOR`: breaking data or API change.
   - `MINOR`: features.
   - `PATCH`: fixes only.
2. Branch: `<agent>/release/vX.Y.Z`.
3. Draft the notes from merged PRs: `pnpm release:draft v<previous>`. This needs `GITHUB_TOKEN` and
   `GITHUB_REPOSITORY`.
4. Write `docs/releases/vX.Y.Z.md`. Front matter:
   ```
   ---
   tag: vX.Y.Z
   target: HEAD
   title: vX.Y.Z — <short name>
   date: YYYY-MM-DD
   ---
   ```
   Sections, in this order (omit empty ones):
   - ✨ New
   - 🔧 Improved
   - 🐛 Fixed (with issue numbers)
   - 🔒 Security
   - 📊 Evaluation (table with result and target; say post-hoc where it applies)
   - ⚠️ Known issues
   - 🤖 Agent notes (which agent built what; what a person verified)

   End with the attribution line.
5. Move `CHANGELOG.md` Unreleased → `[X.Y.Z] — date`, and bump `version` in `package.json`.
6. Open the PR (`chore(release): vX.Y.Z`), wait for CI, and merge. `.github/workflows/release.yml` creates the
   tag on the merge commit and publishes the GitHub release. Preview it with `pnpm release:dry-run`.
7. Verify: `gh api repos/copsman/mbzuai-Shadowgraph/releases/tags/vX.Y.Z`.

The parser and planner are unit-tested (`scripts/repo/release.test.ts`). The test also checks that every
committed note parses.

# Architecture decision records

`docs/adr/NNN-<kebab-title>.md`, numbered after the last one:

```
# ADR-NNN: <decision>
**Status:** proposed | accepted | superseded by ADR-MMM · **Requirement:** US-n
**Context.** forces and constraints
**Decision.** what we do
**Consequences.** good and bad, with numbers when measured
**Alternatives.** what was rejected and why
```

Write one for a new dependency of substance, a security boundary, a data-model change or a model/vendor
choice. Link it from `docs/architecture.md`.
