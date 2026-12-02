import { PageHeader } from "@/components/PageHeader";
import { LeakTrace } from "@/components/scenarios/LeakTrace";

export const metadata = { title: "Trace a leaked document" };

export default function LeakPage() {
  return (
    <>
      <PageHeader
        eyebrow="Investigation"
        title="Trace a leaked document"
        description="Find where a leaked document came from and who handled it. Identical content is the strongest evidence; similar titles, the same names, the same work session and the same organization add to it."
      />
      <LeakTrace />
    </>
  );
}
