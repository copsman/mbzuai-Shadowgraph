# Changelog

All notable changes. Format: Keep a Changelog; versions follow SemVer.

## [1.0.0] — 2026-11-30
### Added
- Batch worker `sg`: Govdocs1 extraction (ExifTool, SHA-256, embedded dates), data profile, load, link engine with
  evidence, generic-value filter, consistency flags, identity resolution (blocking, Jev, constrained clustering),
  categorization, seeded evaluation sampling.
- Web app: search and filters, file/identity/hub pages, 2-hop graph with edge evidence and explanations, Ask
  (NL-to-SQL with five safety layers), user-study mode, login, health endpoint, rate limits, request ids.
- Evaluation harness with pre-registered thresholds, record/replay cache, regression gate, CI replay.
- Deployment on Vercel + Supabase (RLS, least-privilege roles).
### Changed
- Identity resolution v2 (code-stated name facts, initial-conflict rule, companion Noul) replaces v1 in production
  after error analysis; v1 results remain reported.
### Security
- exiftool-vendored 39 (argument-injection advisory); PostCSS override (path-traversal advisories).
