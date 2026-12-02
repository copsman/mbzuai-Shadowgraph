import { LeadList, type LeadView } from "./LeadList";
import { Timeline } from "./Timeline";

type Ev = { kind: string; text: string; weight: number };
const arr = <T,>(v: unknown): T[] => (Array.isArray(v) ? (v as T[]) : []);

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="break-inside-avoid space-y-2">
      <h2 className="text-base font-semibold">{title}</h2>
      {children}
    </section>
  );
}

/** Renders a saved case's results snapshot (as it was when saved) for the case page and the printable report. */
export function CaseResults({ scenario, results }: { scenario: string; results: unknown }) {
  const r = (results ?? {}) as Record<string, unknown>;
  if (scenario === "leak") {
    const sources: LeadView[] = arr<{
      item: { id: number; title: string | null; file_name: string };
      score: number;
      evidence: Ev[];
    }>(r.sources).map((s) => ({
      key: `f${s.item.id}`,
      label: s.item.title || s.item.file_name,
      sublabel: s.item.file_name,
      href: `/files/${s.item.id}`,
      score: s.score,
      evidence: s.evidence ?? [],
    }));
    const suspects: LeadView[] = arr<{
      item: { identity_id: number; name: string };
      score: number;
      evidence: Ev[];
    }>(r.suspects).map((s) => ({
      key: `p${s.item.identity_id}`,
      label: s.item.name,
      href: `/people/${s.item.identity_id}`,
      score: s.score,
      evidence: s.evidence ?? [],
    }));
    const timeline = arr<{ at: string; label: string; file_id: number }>(r.timeline).map((t) => ({
      at: t.at,
      label: t.label,
      href: `/files/${t.file_id}`,
    }));
    return (
      <div className="space-y-6">
        <Section title="Where it likely came from">
          <LeadList leads={sources} empty="No likely source was found." />
        </Section>
        <Section title="People to talk to">
          <LeadList leads={suspects} empty="No named person is linked to the sources." />
        </Section>
        <Section title="Timeline">
          <Timeline events={timeline} />
        </Section>
      </div>
    );
  }
  if (scenario === "author")
    return (
      <Section title="Likely authors">
        <LeadList
          leads={arr<{
            item: { identity_id: number; name: string };
            score: number;
            evidence: Ev[];
          }>(r.leads).map((l) => ({
            key: `p${l.item.identity_id}`,
            label: l.item.name,
            href: `/people/${l.item.identity_id}`,
            score: l.score,
            evidence: l.evidence ?? [],
          }))}
          empty="No likely author was found."
        />
      </Section>
    );
  if (scenario === "footprint")
    return (
      <Section
        title={`Collaborators (${arr(r.collaborators).length}) · ${Number(r.files ?? 0)} files`}
      >
        <LeadList
          leads={arr<{ identity_id: number; name: string; shared_files: number; how: string[] }>(
            r.collaborators,
          ).map((c) => ({
            key: `p${c.identity_id}`,
            label: c.name,
            href: `/people/${c.identity_id}`,
            sublabel: `${c.shared_files} shared files`,
            score: Math.min(1, c.shared_files / Math.max(1, Number(r.files ?? 1))),
            evidence: (c.how ?? []).map((h) => ({
              kind: h,
              text: h.replace(/_/g, " "),
              weight: 0,
            })),
          }))}
          empty="No collaborators."
        />
      </Section>
    );
  return (
    <Section title="Files with signs of altered metadata">
      <LeadList
        max={50}
        leads={arr<{ file_id: number; title: string | null; score: number; evidence: Ev[] }>(
          r.leads,
        ).map((l) => ({
          key: `f${l.file_id}`,
          label: l.title ?? `file ${l.file_id}`,
          href: `/files/${l.file_id}`,
          score: l.score,
          evidence: l.evidence ?? [],
        }))}
        empty="Nothing suspicious was found."
      />
    </Section>
  );
}
