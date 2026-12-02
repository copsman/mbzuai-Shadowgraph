import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { CaseResults } from "@/components/scenarios/CaseResults";
import { SCENARIOS } from "@/components/scenarios/catalog";
import { LeadList } from "@/components/scenarios/LeadList";
import { toIsoDate } from "@/components/scenarios/MetaFields";
import { SaveCaseButton } from "@/components/scenarios/SaveCaseButton";
import { SummaryCard } from "@/components/scenarios/SummaryCard";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

describe("scenario catalog", () => {
  it("offers the four playbooks with a question an operator recognises", () => {
    expect(SCENARIOS.map((s) => s.slug)).toEqual(["leak", "author", "footprint", "tampering"]);
    for (const s of SCENARIOS) expect(s.question).toMatch(/\?$/);
  });
});

describe("LeadList", () => {
  it("ranks leads with a score out of 100, a link to verify and the evidence", () => {
    render(
      <LeadList
        empty="none"
        leads={[
          {
            key: "a",
            label: "Budget 2005",
            href: "/files/1",
            score: 0.97,
            evidence: [{ kind: "x", text: "identical content", weight: 0.97 }],
          },
          {
            key: "b",
            label: "Draft",
            score: 0.4,
            evidence: Array.from({ length: 6 }, (_, i) => ({
              kind: `k${i}`,
              text: `reason ${i}`,
              weight: 0.1,
            })),
          },
        ]}
      />,
    );
    const items = screen
      .getAllByRole("listitem")
      .filter((li) => li.querySelector("[aria-label^='score']"));
    expect(within(items[0]!).getByRole("link", { name: "Budget 2005" })).toHaveAttribute(
      "href",
      "/files/1",
    );
    expect(within(items[0]!).getByLabelText("score 97 of 100")).toBeInTheDocument();
    expect(within(items[0]!).getByText("identical content")).toBeInTheDocument();
    expect(within(items[1]!).getByText("+2 more")).toBeInTheDocument();
  });
  it("explains an empty result", () => {
    render(<LeadList leads={[]} empty="No file resembles it." />);
    expect(screen.getByText("No file resembles it.")).toBeInTheDocument();
  });
});

describe("SummaryCard", () => {
  it("labels AI text and the standard summary differently, and always as leads to verify", () => {
    const { rerender } = render(<SummaryCard summary={{ summary: "S", source: "gpt-5.4-mini" }} />);
    expect(screen.getByText("AI (gpt-5.4-mini)")).toBeInTheDocument();
    expect(screen.getByText("checked against the evidence")).toBeInTheDocument();
    rerender(<SummaryCard summary={{ summary: "S", source: "template" }} />);
    expect(screen.getByText("standard summary")).toBeInTheDocument();
    expect(screen.getByText("leads to verify, not conclusions")).toBeInTheDocument();
  });
});

describe("dates typed by the operator", () => {
  it("accepts 'YYYY-MM-DD HH:MM' as UTC and ignores invalid text", () => {
    expect(toIsoDate("2004-03-01 10:00")).toBe("2004-03-01T10:00:00.000Z");
    expect(toIsoDate("2004-03-01T10:00:00Z")).toBe("2004-03-01T10:00:00.000Z");
    expect(toIsoDate("  ")).toBeUndefined();
    expect(toIsoDate("next tuesday")).toBeUndefined();
  });
});

describe("SaveCaseButton", () => {
  beforeEach(() => vi.restoreAllMocks());
  it("saves the case with title and notes and links to the report", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue(json({ id: 7 }, 201));
    const user = userEvent.setup();
    render(
      <SaveCaseButton
        payload={{
          scenario: "leak",
          title: "Leak trace: budget.pdf",
          inputs: { a: 1 },
          results: { sources: [] },
          summary: "s",
        }}
      />,
    );
    await user.click(screen.getByRole("button", { name: "Save case" }));
    const dialog = screen.getByRole("dialog", { name: "Save this investigation" });
    await user.type(within(dialog).getByLabelText("Notes (optional)"), "Ask John first");
    await user.click(within(dialog).getByRole("button", { name: "Save case" }));
    expect(await within(dialog).findByText("Case #7 saved.")).toBeInTheDocument();
    expect(within(dialog).getByRole("link", { name: "Printable report" })).toHaveAttribute(
      "href",
      "/cases/7/report",
    );
    expect(JSON.parse(String(fetchMock.mock.calls[0]![1]!.body))).toMatchObject({
      scenario: "leak",
      title: "Leak trace: budget.pdf",
      notes: "Ask John first",
    });
  });
  it("reports a failed save", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(json({ error: "x" }, 500));
    const user = userEvent.setup();
    render(
      <SaveCaseButton payload={{ scenario: "author", title: "T", inputs: {}, results: {} }} />,
    );
    await user.click(screen.getByRole("button", { name: "Save case" }));
    await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Save case" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("could not be saved");
  });
});

describe("CaseResults (saved snapshot)", () => {
  it("renders a leak case: sources, people and timeline", () => {
    render(
      <CaseResults
        scenario="leak"
        results={{
          sources: [
            {
              item: { id: 3, title: "Budget", file_name: "b.doc" },
              score: 0.9,
              evidence: [{ kind: "k", text: "identical content", weight: 0.9 }],
            },
          ],
          suspects: [{ item: { identity_id: 5, name: "John Smith" }, score: 0.9, evidence: [] }],
          timeline: [{ at: "2004-03-01T10:00:00Z", label: "Budget", file_id: 3 }],
        }}
      />,
    );
    expect(screen.getByRole("heading", { name: "Where it likely came from" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "John Smith" })).toHaveAttribute("href", "/people/5");
    expect(screen.getByRole("list", { name: "Timeline" })).toHaveTextContent("2004-03-01 10:00");
  });
  it("renders the other scenarios and survives malformed snapshots", () => {
    const { rerender } = render(
      <CaseResults
        scenario="author"
        results={{ leads: [{ item: { identity_id: 1, name: "Ann" }, score: 0.5, evidence: [] }] }}
      />,
    );
    expect(screen.getByRole("link", { name: "Ann" })).toBeInTheDocument();
    rerender(
      <CaseResults
        scenario="footprint"
        results={{
          files: 4,
          collaborators: [
            { identity_id: 2, name: "Bob", shared_files: 2, how: ["same_work_session"] },
          ],
        }}
      />,
    );
    expect(screen.getByText("same work session")).toBeInTheDocument();
    rerender(<CaseResults scenario="tampering" results={null} />);
    expect(screen.getByText("Nothing suspicious was found.")).toBeInTheDocument();
  });
});
