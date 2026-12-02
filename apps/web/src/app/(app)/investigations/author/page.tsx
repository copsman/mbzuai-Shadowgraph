import { PageHeader } from "@/components/PageHeader";
import { AuthorFinder } from "@/components/scenarios/AuthorFinder";

export const metadata = { title: "Who wrote this?" };

export default function AuthorPage() {
  return (
    <>
      <PageHeader
        eyebrow="Investigation"
        title="Who wrote this?"
        description="For a document whose author is missing or generic, rank the people whose other files look most like it: same work session, same organization and software, similar titles."
      />
      <AuthorFinder />
    </>
  );
}
