import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { BarChartCard } from "@/components/charts/BarChartCard";
import { EmptyState } from "@/components/EmptyState";
import { EvidenceChips, evidenceFields } from "@/components/EvidenceChips";
import { PageHeader } from "@/components/PageHeader";
import { StatCard, formatCount } from "@/components/StatCard";

describe("StatCard", () => {
  it("formats counts and shows label and hint", () => {
    render(<StatCard label="Files parsed" value={19554} hint="of 19,726 files" />);
    expect(screen.getByText("19,554")).toBeInTheDocument();
    expect(screen.getByText("Files parsed")).toBeInTheDocument();
    expect(screen.getByText("of 19,726 files")).toBeInTheDocument();
  });
  it("shows a dash for missing numbers and passes strings through", () => {
    expect(formatCount(null)).toBe("—");
    expect(formatCount(Number.NaN)).toBe("—");
    render(<StatCard label="Active years" value="1998–2004" />);
    expect(screen.getByText("1998–2004")).toBeInTheDocument();
  });
});

describe("EvidenceChips", () => {
  it("normalises stored evidence shapes", () => {
    expect(evidenceFields({ fields: [{ field: "author", value: "Smith", file_id: 3 }] })).toEqual([
      { field: "author", value: "Smith", file_id: 3 },
    ]);
    expect(evidenceFields([{ field: "sha256", value: "ab" }, { nope: 1 }])).toHaveLength(1);
    expect(evidenceFields(null)).toEqual([]);
  });
  it("renders field = value chips, capped with a remainder", () => {
    const fields = Array.from({ length: 5 }, (_, i) => ({
      field: `f${i}`,
      value: i === 1 ? null : `v${i}`,
    }));
    render(<EvidenceChips evidence={{ fields }} max={3} />);
    const list = screen.getByRole("list", { name: "Evidence" });
    expect(within(list).getAllByRole("listitem")).toHaveLength(4);
    expect(within(list).getByText("v0")).toBeInTheDocument();
    expect(within(list).getByText("—")).toBeInTheDocument();
    expect(within(list).getByText("+2 more")).toBeInTheDocument();
  });
  it("says when there is no evidence", () => {
    render(<EvidenceChips evidence={{}} />);
    expect(screen.getByText("no stored evidence")).toBeInTheDocument();
  });
});

describe("BarChartCard", () => {
  const data = [
    { label: "2003", value: 900 },
    { label: "2004", value: 1234 },
  ];
  it("switches between chart and an accessible table of the same numbers", async () => {
    const user = userEvent.setup();
    render(<BarChartCard title="Files by year created" data={data} />);
    const chartBtn = screen.getByRole("button", { name: "Chart" });
    const tableBtn = screen.getByRole("button", { name: "Table" });
    expect(chartBtn).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByTestId("bar-chart")).toBeInTheDocument();
    await user.click(tableBtn);
    expect(tableBtn).toHaveAttribute("aria-pressed", "true");
    const table = screen.getByRole("table", { name: "Files by year created" });
    expect(within(table).getByRole("cell", { name: "1,234" })).toBeInTheDocument();
    expect(within(table).getAllByRole("row")).toHaveLength(3);
  });
  it("shows an empty message without data", () => {
    render(<BarChartCard title="Categories" data={[]} />);
    expect(screen.getByText("No data yet.")).toBeInTheDocument();
  });
});

describe("PageHeader and EmptyState", () => {
  it("renders a level-1 heading, description and actions", () => {
    render(<PageHeader title="People" description="Every person" actions={<button>Go</button>} />);
    expect(screen.getByRole("heading", { level: 1, name: "People" })).toBeInTheDocument();
    expect(screen.getByText("Every person")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Go" })).toBeInTheDocument();
  });
  it("explains empty results", () => {
    render(<EmptyState title="No files match">Try fewer words</EmptyState>);
    expect(screen.getByText("No files match")).toBeInTheDocument();
    expect(screen.getByText("Try fewer words")).toBeInTheDocument();
  });
});
