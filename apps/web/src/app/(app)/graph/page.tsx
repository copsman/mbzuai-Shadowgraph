import { isNodeKey } from "@sg/core";
import { GraphWorkspace } from "@/components/graph/GraphWorkspace";
import { PageHeader } from "@/components/PageHeader";
import { readParams, type RawParams } from "@/lib/params";

export const metadata = { title: "Link analysis" };

export default async function GraphPage({ searchParams }: { searchParams: Promise<RawParams> }) {
  const sp = readParams(await searchParams);
  const seeds = [sp.node, ...(sp.nodes ?? "").split(",")].filter(isNodeKey).slice(0, 20);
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
