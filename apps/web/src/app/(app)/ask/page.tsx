import { AskPanel } from "@/components/AskPanel";
import { PageHeader } from "@/components/PageHeader";
import { readParams, type RawParams } from "@/lib/params";

export const metadata = { title: "Ask a question" };

export default async function AskPage({ searchParams }: { searchParams: Promise<RawParams> }) {
  const q = readParams(await searchParams).q ?? "";
  return (
    <>
      <PageHeader
        title="Ask a question"
        description="Your question is turned into a read-only database query over the metadata. The query and the returned records are always shown so you can check the answer; questions that try to change data are refused."
      />
      <AskPanel initialQuestion={q.slice(0, 500)} />
    </>
  );
}
