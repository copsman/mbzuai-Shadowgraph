import {
  Briefcase,
  FlaskConical,
  LayoutDashboard,
  LifeBuoy,
  MessageSquareText,
  Network,
  Search,
  Users,
  type LucideIcon,
} from "lucide-react";

export interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
  /** One line shown in the command palette and tooltips. */
  description: string;
  keywords?: string[];
}

export interface NavGroup {
  label: string;
  items: NavItem[];
}

/** Every feature is reachable from the sidebar (and the ⌘K palette, which reuses this list). */
export const NAV: NavGroup[] = [
  {
    label: "Workspace",
    items: [
      {
        href: "/",
        label: "Overview",
        icon: LayoutDashboard,
        description: "The collection at a glance and where to start",
        keywords: ["dashboard", "home", "stats"],
      },
      {
        href: "/investigations",
        label: "Investigations",
        icon: Briefcase,
        description:
          "Ready playbooks: leaked document, who wrote this, person footprint, tampering",
        keywords: [
          "leak",
          "case",
          "scenario",
          "playbook",
          "trace",
          "author",
          "tampering",
          "footprint",
        ],
      },
      {
        href: "/search",
        label: "Search files",
        icon: Search,
        description: "Find files by title, author, organization or software",
        keywords: ["find", "files", "documents"],
      },
      {
        href: "/graph",
        label: "Link analysis",
        icon: Network,
        description: "Interactive graph: expand, filter, find paths, AI insights",
        keywords: ["graph", "network", "links", "path", "connections"],
      },
      {
        href: "/people",
        label: "People",
        icon: Users,
        description: "Identities merged from name variants",
        keywords: ["authors", "identities", "persons"],
      },
      {
        href: "/ask",
        label: "Ask a question",
        icon: MessageSquareText,
        description: "Plain-English questions answered with a visible, read-only query",
        keywords: ["sql", "question", "nl"],
      },
    ],
  },
  {
    label: "Research",
    items: [
      {
        href: "/study",
        label: "User study",
        icon: FlaskConical,
        description: "Facilitator page for the user study (real participants only)",
        keywords: ["participant", "sus"],
      },
    ],
  },
  {
    label: "Support",
    items: [
      {
        href: "/help",
        label: "Help",
        icon: LifeBuoy,
        description: "Operator guide, glossary and keyboard shortcuts",
        keywords: ["guide", "about", "shortcuts"],
      },
    ],
  },
];

export const SIDEBAR_COOKIE = "sg_sidebar";

export const NAV_ITEMS: NavItem[] = NAV.flatMap((g) => g.items);

/** A nav item is active on its own page and on pages below it ("/" only on itself). */
export function isActive(pathname: string, href: string): boolean {
  if (href === "/") return pathname === "/";
  return pathname === href || pathname.startsWith(`${href}/`);
}

const SECTION: Record<string, { label: string; href: string }> = {
  search: { label: "Search files", href: "/search" },
  files: { label: "Search files", href: "/search" },
  people: { label: "People", href: "/people" },
  graph: { label: "Link analysis", href: "/graph" },
  investigations: { label: "Investigations", href: "/investigations" },
  cases: { label: "Investigations", href: "/investigations" },
  hubs: { label: "Search files", href: "/search" },
  ask: { label: "Ask a question", href: "/ask" },
  study: { label: "User study", href: "/study" },
  help: { label: "Help", href: "/help" },
};
const DETAIL: Record<string, string> = {
  cases: "Case",
  files: "File",
  people: "Person",
  software: "Software",
  device: "Device",
};

const SCENARIO_LABEL: Record<string, string> = {
  leak: "Leaked document",
  author: "Who wrote this?",
  footprint: "Person footprint",
  tampering: "Tampering check",
};

export interface Crumb {
  label: string;
  href?: string;
}

/** Breadcrumbs from the URL alone (pages may refine the last label with the entity name). */
export function breadcrumbs(pathname: string): Crumb[] {
  const parts = pathname.split("/").filter(Boolean);
  const out: Crumb[] = [{ label: "Overview", href: "/" }];
  if (!parts.length) return [{ label: "Overview" }];
  const section = SECTION[parts[0]!];
  if (section) out.push({ label: section.label, href: section.href });
  if (parts[0] === "hubs" && parts[1]) out.push({ label: DETAIL[parts[1]] ?? "Hub" });
  else if (parts[0] === "people" && parts[1] === "review") out.push({ label: "Review merges" });
  else if (parts[0] === "investigations" && parts[1])
    out.push({ label: SCENARIO_LABEL[parts[1]] ?? "Playbook" });
  else if (parts.length > 1 && DETAIL[parts[0]!]) out.push({ label: DETAIL[parts[0]!]! });
  const last = out[out.length - 1]!;
  return [...out.slice(0, -1), { label: last.label }];
}
