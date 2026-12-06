# ADR-003: Generic-value filter

**Status:** accepted · **Requirement:** US-4

**Context.** Values such as "Administrator", "User", agency names and very common software create meaningless
hubs that link unrelated files.

**Decision.** A value is generic if it is on a stoplist, looks like an organization, or (people) appears on >1% of
files and ≥50 files; software is generic above 1%. Generic hub edges are stored but hidden by default
(`edges.generic`, UI toggle "show generic values"); a generic value never creates a file↔file link on its own —
it needs a second signal (same non-generic author).

**Consequences.** 6,375 of 19,569 edges (32.6%) are hidden by default; analysts can re-enable them when they
suspect deliberately altered metadata. Thresholds are configuration (`DEFAULT_GENERIC_OPTIONS`).

**Alternatives considered.**
- *Frequency only* (a value is generic above a share of files): misses rare placeholders such as "user" on a few
  files and agency names, so the stoplist and the organization check stay.
- *IDF-style down-weighting instead of hiding* (rejected: every generic edge would still be drawn and would still
  link unrelated files; a stored `generic` flag is simpler to explain and to toggle in the UI).
- *Drop generic values at load time* (rejected: analysts lose them when they suspect altered metadata; storing and
  hiding keeps them one toggle away).
