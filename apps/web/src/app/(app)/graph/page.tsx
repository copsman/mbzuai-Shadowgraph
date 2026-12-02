import { GraphWorkspace } from "@/components/graph/GraphWorkspace";
import { PageHeader } from "@/components/PageHeader";

export const metadata = { title: "Link analysis" };

const KEY = /^(file|person|identity|software|device):\d+$/;

export default async function GraphPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const sp = await searchParams;
  const seeds = [sp.node, ...(sp.nodes ?? "").split(",")]
    .filter((k): k is string => !!k && KEY.test(k))
    .slice(0, 20);
  return (
    <>
      <PageHeader
        title="Link analysis"
        description="Explore how files, people, software and cameras connect. Expand items, filter by link type and time, find the path between two items, and let AI explain what you see — every link keeps its evidence."
      />
      <GraphWorkspace seeds={seeds} />
    </>
  );
}
