import { Sparkles } from "lucide-react";
import { Badge } from "@/components/ui/badge";

/** The case summary: AI-written when it passed the grounding check, otherwise the standard summary. */
export function SummaryCard({ summary }: { summary: { summary: string; source: string } }) {
  const ai = summary.source !== "template";
  return (
    <div
      className="rounded-xl border bg-accent/30 p-4"
      data-testid="case-summary"
      aria-live="polite"
    >
      <p className="flex items-start gap-2 text-sm leading-relaxed">
        <Sparkles className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
        <span>{summary.summary}</span>
      </p>
      <div className="mt-2 flex flex-wrap gap-1.5 pl-6">
        <Badge variant="outline">{ai ? `AI (${summary.source})` : "standard summary"}</Badge>
        <Badge variant="secondary">
          {ai ? "checked against the evidence" : "built from the evidence"}
        </Badge>
        <Badge variant="secondary">leads to verify, not conclusions</Badge>
      </div>
    </div>
  );
}
