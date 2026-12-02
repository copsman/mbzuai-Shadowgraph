---
name: ui-components
description: Build or change the Shadowgraph web UI (Next.js App Router, Tailwind CSS v4, shadcn/ui, lucide icons, next-themes light/dark, cmdk command palette, Sigma.js graph) so it stays modern, accessible and easy for any operator. Use for any page, component, layout, theme or interaction change in apps/web.
---

# UI components

Before writing UI code, search the `modern-web-guidance` skill:
`npx -y modern-web-guidance@latest search "<2–5 word pattern>"`.
Then apply the `shadcn` skill (components), `vercel-react-best-practices` (performance),
`web-design-guidelines` (review) and `vercel-react-view-transitions` (page transitions).

## Structure (apps/web/src)

- `app/`: routes; server components by default, `"use client"` only where interaction needs it.
- `components/ui/`: shadcn/ui primitives (generated, then owned by us).
- `components/shell/`: sidebar, top bar, command palette, theme toggle, breadcrumbs.
- `components/graph/`: the Sigma.js workspace and graph panels.
- `components/scenarios/`: investigation wizards.
- `lib/`: server helpers (`server.ts`, `session.ts`, `ai.ts`) and client utilities.

## Rules for an operator-friendly UI

- Every page has a title, one sentence of explanation, a primary action, and empty / loading (skeleton) /
  error states.
- Navigation: the sidebar lists every feature, breadcrumbs show where you are, ⌘K / Ctrl+K reaches files,
  people, scenarios and Ask.
- **Evidence everywhere:** a link, suspect or AI sentence shows *why*, as field chips (`field = value`). AI text
  is labelled AI and grounded.
- **Accessibility:**
  - Semantic HTML and Radix primitives.
  - A visible focus ring.
  - WCAG AA contrast in **both** themes; colours are theme tokens (CSS variables), never hard-coded hex.
  - `prefers-reduced-motion` respected.
  - No information carried by colour alone (graph legends use shape or label too).
- Responsive down to tablet width. Tables scroll horizontally inside their card, never the page.
- Do not upload user files. Browser-side parsing only (scenarios).
- `loading.tsx` goes on detail routes only (`files/[id]`, `people/[id]`, …). One on the whole `(app)` shell made
  list → detail navigations hang in production (Next.js 15.5).
- Graph workspace (`components/graph/*`):
  - Sigma.js is pinned to 3.x: v4 changed its settings API.
  - Never put a `type` attribute on graph nodes; Sigma reads it as a render program. Use `ntype`.
  - Analytics live in `lib/graph/analysis.ts` (pure, tested).
  - The canvas needs the **List** tab as its accessible alternative.
- Charts: one measure per chart, theme tokens (`var(--chart-1)`), hover tooltips, and a table view
  (`components/charts/BarChartCard.tsx`). Canvas/WebGL renderers get colours via `themeColors()` in
  `lib/colors.ts`.

## Tests (required)

- **Component test:** `apps/web/test/<Component>.test.tsx` (Testing Library, jsdom), covering states and
  keyboard interaction.
- **e2e flow:** `tests/e2e/*.spec.ts`, with an axe scan of every new page (0 serious/critical), and a check of
  dark mode for new colour tokens.
- `pnpm check`, `pnpm build && pnpm e2e` green before the PR.
