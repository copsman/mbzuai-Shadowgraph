import { FileSearch, Fingerprint, type LucideIcon, ShieldAlert, UserSearch } from "lucide-react";

export interface Scenario {
  slug: "leak" | "author" | "footprint" | "tampering";
  title: string;
  question: string;
  description: string;
  icon: LucideIcon;
}

/** Ready-made investigations an operator can start without knowing the data model (US-20 – US-23). */
export const SCENARIOS: Scenario[] = [
  {
    slug: "leak",
    title: "Trace a leaked document",
    question: "A document leaked — where did it come from, and who handled it?",
    description:
      "Start from the leaked copy (or find it in the collection). Shadowgraph finds identical and similar files and ranks the people behind them, with the evidence for each.",
    icon: FileSearch,
  },
  {
    slug: "author",
    title: "Who wrote this?",
    question: "The author field is empty or says “Administrator” — who probably wrote it?",
    description:
      "Compares the document's organization, software, date and title with everyone else's files and ranks likely authors.",
    icon: UserSearch,
  },
  {
    slug: "footprint",
    title: "Person footprint",
    question: "What did this person touch, when, and with whom?",
    description:
      "Every file, name spelling, organization, software and camera, collaborators and flagged files for one person, on a timeline.",
    icon: Fingerprint,
  },
  {
    slug: "tampering",
    title: "Tampering and backdating check",
    question: "Has anyone altered or backdated document metadata?",
    description:
      "Ranks files whose dates contradict each other or their software, made with software that cannot produce them, or existing in many versions.",
    icon: ShieldAlert,
  },
];
