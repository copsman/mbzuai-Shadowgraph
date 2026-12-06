import Link from "next/link";
import { PageHeader } from "@/components/PageHeader";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { LINK_LABEL } from "@/lib/labels";

export const metadata = { title: "Help" };

const TASKS: { q: string; a: React.ReactNode }[] = [
  {
    q: "Find a document",
    a: (
      <>
        Use <Link href="/search">Search files</Link> or press <kbd>Ctrl</kbd>/<kbd>⌘</kbd> +{" "}
        <kbd>K</kbd> anywhere and type part of a title or file name. Filters narrow by category,
        file type, creation year or whether an author is recorded. Files whose date is later than
        the collection itself are marked “Date after collection” and listed last.
      </>
    ),
  },
  {
    q: "See who made a file and what else they made",
    a: (
      <>
        Open the file. <b>Connections</b> lists its author, last editor, software and camera; click
        a person to open their profile with all their files and spellings of their name.
      </>
    ),
  },
  {
    q: "Understand why two things are linked",
    a: (
      <>
        Every link lists the metadata fields that created it (for example{" "}
        <code>author = Smith, John</code>). In the graph, click a link to see its evidence and, if
        you like, a plain-English explanation that only uses that evidence.
      </>
    ),
  },
  {
    q: "Find how two people or files are connected",
    a: (
      <>
        Open <Link href="/graph">Link analysis</Link>, choose the <b>Path</b> tab and type the two
        names or titles in <b>From</b> and <b>To</b>, then <b>Find path</b>. The shortest chains of
        evidence are drawn on the graph; generic values such as “Administrator” are left out.
      </>
    ),
  },
  {
    q: "Find files made together",
    a: (
      <>
        A file page shows its <b>work session</b>: files created within 10 minutes of each other on
        the same device or software, and exact duplicates (same content hash).
      </>
    ),
  },
  {
    q: "Ask a question in plain English",
    a: (
      <>
        <Link href="/ask">Ask a question</Link> turns your question into a read-only database query.
        The query and the records are shown under the answer so you can check it. Requests to change
        or delete data are refused.
      </>
    ),
  },
  {
    q: "Trace a leaked document or run another investigation",
    a: (
      <>
        <Link href="/investigations">Investigations</Link> has four guided playbooks: trace a leaked
        document, who wrote this document, a person&apos;s footprint, and a tampering check. For a
        leak you can drop the leaked file itself; it is read in your browser and never uploaded.
        Results are leads to verify, each with its evidence. Save them as a case to print a report.
      </>
    ),
  },
  {
    q: "Spot suspicious metadata",
    a: (
      <>
        Yellow flags mark dates that contradict each other or the software that made the file (for
        example a file older than its software). The <Link href="/">Overview</Link> counts them and
        lists examples.
      </>
    ),
  },
];

const SHORTCUTS: [string, string][] = [
  [
    "Ctrl/⌘ + K",
    "Search or jump to any page, file or person (also the search button in the top bar); full search; ask; switch theme",
  ],
  ["Tab / Shift + Tab", "Move between controls (a skip link jumps straight to the content)"],
  ["Enter", "Open the selected item"],
  ["Esc", "Close a dialog or menu"],
];

export default function HelpPage() {
  return (
    <>
      <PageHeader
        title="Help"
        description="How to use Shadowgraph, what the terms mean, and how far to trust what you see."
      />
      <div className="grid gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <div className="flex flex-col gap-4">
          <Card className="gap-3 py-4">
            <CardHeader className="px-4">
              <CardTitle className="text-base" role="heading" aria-level={2}>
                How do I…
              </CardTitle>
            </CardHeader>
            <CardContent className="px-4">
              <div className="divide-y">
                {TASKS.map((t) => (
                  <details key={t.q} className="group py-3">
                    <summary className="cursor-pointer list-none font-medium marker:hidden">
                      <span
                        className="mr-2 inline-block transition-transform group-open:rotate-90"
                        aria-hidden
                      >
                        ›
                      </span>
                      {t.q}
                    </summary>
                    <p className="mt-2 pl-5 text-sm text-muted-foreground [&_a]:text-primary [&_a]:underline [&_kbd]:rounded [&_kbd]:border [&_kbd]:px-1 [&_kbd]:text-xs">
                      {t.a}
                    </p>
                  </details>
                ))}
              </div>
            </CardContent>
          </Card>
          <Card className="gap-3 py-4" id="about">
            <CardHeader className="px-4">
              <CardTitle className="text-base" role="heading" aria-level={2}>
                About the data and the method
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-2 px-4 text-sm">
              <p>
                Shadowgraph reads <b>metadata only</b> — authors and last editors, organizations,
                authoring software, cameras, embedded dates and content hashes — from 19,726 files
                of the public Govdocs1 corpus (threads 000–019).
              </p>
              <p>
                Files link to <b>people</b>, <b>software</b> and <b>devices</b>. Files link to each
                other only when they are exact duplicates or were created within 10 minutes on the
                same device or software.
              </p>
              <p id="generic" className="scroll-mt-20">
                <b>Generic</b> values are shared accounts or defaults, such as “Administrator” or
                very common software. They are kept and shown with a “generic” badge, but they are
                not used to link files, because thousands of unrelated files share them. The graph
                hides them unless you show them.
              </p>
              <p id="models" className="scroll-mt-20">
                Name variants are merged into people by <b>TypeSafe Jev</b>, a decision model that
                answers typed questions with a calibrated probability; “with identity rules v2”
                means its answers are combined with the second version of the rules in code. The{" "}
                <b>same-person probability</b> on a person page is Jev&apos;s estimate that two
                names belong to one person: higher means more likely, but it is an estimate to
                check, not proof. Categories are assigned the same way, with a confidence.
                Plain-English questions use an OpenAI GPT model to write SQL that is checked and run
                with read-only rights.
              </p>
              <p className="rounded-md bg-warning px-3 py-2 text-warning-foreground">
                Links and merges are <b>leads to verify, not conclusions</b>. Metadata can be wrong,
                shared or edited.
              </p>
            </CardContent>
          </Card>
        </div>
        <div className="flex flex-col gap-4">
          <Card className="gap-3 py-4">
            <CardHeader className="px-4">
              <CardTitle className="text-base" role="heading" aria-level={2}>
                Keyboard shortcuts
              </CardTitle>
            </CardHeader>
            <CardContent className="px-4">
              <dl className="space-y-2 text-sm">
                {SHORTCUTS.map(([k, v]) => (
                  <div key={k}>
                    <dt>
                      <kbd className="rounded border bg-muted px-1.5 py-0.5 font-mono text-xs">
                        {k}
                      </kbd>
                    </dt>
                    <dd className="mt-0.5 text-muted-foreground">{v}</dd>
                  </div>
                ))}
              </dl>
            </CardContent>
          </Card>
          <Card className="gap-3 py-4">
            <CardHeader className="px-4">
              <CardTitle className="text-base" role="heading" aria-level={2}>
                Link types
              </CardTitle>
            </CardHeader>
            <CardContent className="px-4">
              <dl className="space-y-1.5 text-sm">
                {Object.entries(LINK_LABEL).map(([rule, label]) => (
                  <div key={rule} className="flex justify-between gap-3">
                    <dt className="font-medium">{label}</dt>
                    <dd className="font-mono text-xs text-muted-foreground">{rule}</dd>
                  </div>
                ))}
              </dl>
            </CardContent>
          </Card>
        </div>
      </div>
    </>
  );
}
