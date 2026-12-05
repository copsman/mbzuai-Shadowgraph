import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { DetailsPanel, pageHref } from "@/components/graph/DetailsPanel";
import { FiltersPanel } from "@/components/graph/FiltersPanel";
import { InsightsPanel, fileKeysFromRows } from "@/components/graph/InsightsPanel";
import { PathPanel } from "@/components/graph/PathPanel";
import { ReviewQueue } from "@/components/ReviewQueue";
import { defaultFilters, type WNode } from "@/lib/graph/analysis";
import { EXPLAIN_FAILED } from "@/lib/useEdgeExplanation";

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const node = (id: string, label: string, extra: Partial<WNode> = {}): WNode => ({
  id,
  type: id.split(":")[0]!,
  label,
  generic: false,
  ref: Number(id.split(":")[1]),
  ...extra,
});
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

describe("FiltersPanel", () => {
  it("toggles node types, link types and generic values", async () => {
    const onChange = vi.fn();
    const user = userEvent.setup();
    render(
      <FiltersPanel
        filters={defaultFilters()}
        onChange={onChange}
        ruleCounts={{ authored_by: 4 }}
        typeCounts={{ file: 9 }}
        range={null}
      />,
    );
    expect(screen.getByText("9")).toBeInTheDocument();
    await user.click(screen.getByRole("checkbox", { name: /People/ }));
    expect(onChange.mock.calls[0]![0].types.has("person")).toBe(false);
    await user.click(screen.getByRole("checkbox", { name: "author" }));
    expect(onChange.mock.calls[1]![0].rules.has("authored_by")).toBe(false);
    await user.click(screen.getByRole("checkbox", { name: "Generic values" }));
    expect(onChange.mock.calls[2]![0].showGeneric).toBe(true);
    expect(screen.getByText("No dated files in view.")).toBeInTheDocument();
  });
  it("narrows the timeline and never lets the start pass the end", () => {
    const onChange = vi.fn();
    render(
      <FiltersPanel
        filters={defaultFilters()}
        onChange={onChange}
        ruleCounts={{}}
        typeCounts={{}}
        range={[1998, 2008]}
      />,
    );
    fireEvent.change(screen.getByLabelText("From"), { target: { value: "2005" } });
    expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({ years: [2005, 2008] }));
    fireEvent.change(screen.getByLabelText("To"), { target: { value: "1999" } });
    expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({ years: [1998, 1999] }));
  });
});

describe("DetailsPanel", () => {
  it("links each kind of item to its page", () => {
    expect(pageHref({ type: "file", ref: 3 })).toBe("/files/3");
    expect(pageHref({ type: "person", ref: 3, identity: 9 })).toBe("/people/9");
    expect(pageHref({ type: "person", ref: 3, identity: null })).toBe("/people/person-3");
    expect(pageHref({ type: "software", ref: 3 })).toBe("/hubs/software/3");
  });
  it("shows a node with its group and bridge score and wires every action", async () => {
    const fns = {
      onExpand: vi.fn(),
      onHide: vi.fn(),
      onPin: vi.fn(),
      onPathFrom: vi.fn(),
      onPathTo: vi.fn(),
    };
    const user = userEvent.setup();
    render(
      <DetailsPanel
        node={{
          node: node("person:5", "Smith, John", { identity: 2 }),
          links: 7,
          more: 3,
          group: { id: 0, name: "EPA reports" },
          bridge: 0.8,
          pinned: false,
        }}
        edge={null}
        {...fns}
      />,
    );
    expect(screen.getByText("Smith, John")).toBeInTheDocument();
    expect(screen.getByText("7 (+3 not loaded)")).toBeInTheDocument();
    expect(screen.getByText("EPA reports")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Open page" })).toHaveAttribute("href", "/people/2");
    for (const [name, fn] of [
      ["Expand", fns.onExpand],
      ["Path from", fns.onPathFrom],
      ["Path to", fns.onPathTo],
      ["Pin", fns.onPin],
      ["Hide", fns.onHide],
    ] as const) {
      await user.click(screen.getByRole("button", { name }));
      expect(fn).toHaveBeenCalledWith("person:5");
    }
  });
  it("loads a link's evidence and its plain-English explanation", async () => {
    const fetchMock = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(
        json({
          id: 11,
          evidence: { fields: [{ field: "author", value: "Smith" }] },
          explanation: null,
          explanation_source: null,
        }),
      )
      .mockResolvedValueOnce(
        json({
          id: 11,
          evidence: { fields: [] },
          explanation: "Both name Smith as author.",
          explanation_source: "gpt",
        }),
      );
    const user = userEvent.setup();
    render(
      <DetailsPanel
        node={null}
        edge={{
          id: "e11",
          source: "file:1",
          target: "person:5",
          rule: "authored_by",
          generic: false,
          edge_id: 11,
        }}
        edgeEnds={[node("file:1", "Report"), node("person:5", "Smith")]}
        onExpand={vi.fn()}
        onHide={vi.fn()}
        onPin={vi.fn()}
        onPathFrom={vi.fn()}
        onPathTo={vi.fn()}
      />,
    );
    expect(await screen.findByText("Smith", { selector: "span.truncate" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /Explain in plain English/ }));
    expect(await screen.findByTestId("explanation")).toHaveTextContent(
      "Both name Smith as author.",
    );
    expect(fetchMock).toHaveBeenLastCalledWith("/api/edges/11?explain=1");
  });
  it("frees the Explain button and shows an error when the request fails (regression)", async () => {
    vi.spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(
        json({
          id: 11,
          evidence: { fields: [{ field: "author", value: "Smith" }] },
          explanation: null,
          explanation_source: null,
        }),
      )
      .mockRejectedValueOnce(new TypeError("Failed to fetch"))
      .mockResolvedValueOnce(json({ error: "rate limited" }, 429))
      .mockResolvedValueOnce(
        json({
          id: 11,
          evidence: { fields: [] },
          explanation: 'Report lists "Smith" as its author.',
          explanation_source: "template",
        }),
      );
    const user = userEvent.setup();
    render(
      <DetailsPanel
        node={null}
        edge={{
          id: "e11",
          source: "file:1",
          target: "person:5",
          rule: "authored_by",
          generic: false,
          edge_id: 11,
        }}
        edgeEnds={[node("file:1", "Report"), node("person:5", "Smith")]}
        onExpand={vi.fn()}
        onHide={vi.fn()}
        onPin={vi.fn()}
        onPathFrom={vi.fn()}
        onPathTo={vi.fn()}
      />,
    );
    const button = screen.getByRole("button", { name: /Explain in plain English/ });
    await waitFor(() => expect(button).toBeEnabled()); // enabled once the evidence has loaded
    await user.click(button);
    expect(await screen.findByRole("alert")).toHaveTextContent(EXPLAIN_FAILED);
    expect(button).toBeEnabled();
    await user.click(button);
    expect(await screen.findByRole("alert")).toHaveTextContent(EXPLAIN_FAILED);
    expect(button).toBeEnabled();
    await user.click(button);
    expect(await screen.findByTestId("explanation")).toHaveTextContent(
      "(written from the evidence fields by a fixed template)",
    );
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
  it("explains what to do when nothing is selected", () => {
    render(
      <DetailsPanel
        node={null}
        edge={null}
        onExpand={vi.fn()}
        onHide={vi.fn()}
        onPin={vi.fn()}
        onPathFrom={vi.fn()}
        onPathTo={vi.fn()}
      />,
    );
    expect(screen.getByText(/Double-click an item to expand it/)).toBeInTheDocument();
  });
});

describe("PathPanel", () => {
  const props = {
    hops: 4,
    onHops: vi.fn(),
    onClear: vi.fn(),
    onFind: vi.fn(),
    busy: false,
    active: null,
    onShow: vi.fn(),
    onSelect: vi.fn(),
    onFrom: vi.fn(),
    onTo: vi.fn(),
  };
  const end = (key: string, label: string) => ({ key, label });
  it("needs both ends before searching", () => {
    render(<PathPanel {...props} from={end("file:1", "A")} to={null} result={null} />);
    expect(screen.getByRole("button", { name: "Find path" })).toBeDisabled();
    expect(
      within(screen.getByRole("group", { name: "From (file or person)" })).getByText("A"),
    ).toBeInTheDocument();
  });
  it("lets the operator type both ends (#65)", async () => {
    const fetchMock = vi.fn(async () =>
      json({
        files: [{ id: 2441, file_name: "002441.ppt", title: "A Tale of Ticks and Taq" }],
        people: [{ id: 7, display_name: "John Smith", file_count: 3 }],
      }),
    );
    vi.stubGlobal("fetch", fetchMock);
    const onFrom = vi.fn();
    const onTo = vi.fn();
    const user = userEvent.setup();
    render(
      <PathPanel {...props} onFrom={onFrom} onTo={onTo} from={null} to={null} result={null} />,
    );
    expect(screen.getByRole("button", { name: "Find path" })).toBeDisabled();
    await user.type(screen.getByLabelText("From (file or person)"), "ticks");
    await user.click(await screen.findByRole("option", { name: /A Tale of Ticks and Taq/ }));
    expect(onFrom).toHaveBeenCalledWith({ key: "file:2441", label: "A Tale of Ticks and Taq" });
    await user.type(screen.getByLabelText("To (file or person)"), "smith");
    await user.click(await screen.findByRole("option", { name: /John Smith/ }));
    expect(onTo).toHaveBeenCalledWith({ key: "identity:7", label: "John Smith" });
    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining("/api/search?q=smith"),
      expect.anything(),
    );
    vi.unstubAllGlobals();
  });
  it("enables the search once both ends are set and can change an end", async () => {
    const onFind = vi.fn();
    const onFrom = vi.fn();
    const user = userEvent.setup();
    render(
      <PathPanel
        {...props}
        onFind={onFind}
        onFrom={onFrom}
        from={end("file:1", "A")}
        to={end("identity:7", "John Smith")}
        result={null}
      />,
    );
    await user.click(screen.getByRole("button", { name: "Find path" }));
    expect(onFind).toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "Change From (file or person)" }));
    expect(onFrom).toHaveBeenCalledWith(null);
  });
  it("lists each path hop by hop and can show it on the graph", async () => {
    const onShow = vi.fn();
    const user = userEvent.setup();
    render(
      <PathPanel
        {...props}
        onShow={onShow}
        from={end("file:1", "A")}
        to={end("file:2", "B")}
        result={{
          hops: 2,
          truncated: false,
          visited: 10,
          paths: [
            {
              nodes: [node("file:1", "A"), node("person:3", "Smith"), node("file:2", "B")],
              edges: [
                {
                  id: "e1",
                  source: "file:1",
                  target: "person:3",
                  rule: "authored_by",
                  generic: false,
                  edge_id: 1,
                },
                {
                  id: "e2",
                  source: "file:2",
                  target: "person:3",
                  rule: "authored_by",
                  generic: false,
                  edge_id: 2,
                },
              ],
            },
          ],
        }}
      />,
    );
    const path = screen.getByText("Path 1 · 2 hops").closest("li")!;
    expect(within(path).getAllByText("author")).toHaveLength(2);
    await user.click(within(path).getByRole("button", { name: "Show on graph" }));
    expect(onShow).toHaveBeenCalledWith(0);
  });
  it("says why nothing was found", () => {
    render(
      <PathPanel
        {...props}
        from={end("file:1", "A")}
        to={end("file:2", "B")}
        result={{ hops: null, truncated: false, visited: 3, paths: [] }}
      />,
    );
    expect(screen.getByText(/No connection within 4 hops/)).toBeInTheDocument();
  });
});

describe("InsightsPanel", () => {
  const base = {
    visibleKeys: ["file:1", "person:5"],
    visibleEdges: ["e1"],
    communities: { "file:1": 0, "person:5": 0 },
    groups: [
      { id: 0, size: 2, color: "#000", name: "Around Smith", lead: node("person:5", "Smith") },
    ],
    brokers: [],
  };
  it("collects file ids from an answer", () => {
    expect(
      fileKeysFromRows([
        { file_id: 3 },
        { file_a: 4, file_b: 3 },
        { file_id: null },
        { title: "x" },
      ]),
    ).toEqual(["file:3", "file:4"]);
  });
  it("explains the visible graph and turns mentioned items into chips", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue(
      json({
        summary: 'One file by "Smith".',
        source: "template",
        grounded: true,
        groups: [{ id: 0, name: "EPA", source: "template" }],
        entities: [{ key: "person:5", label: "Smith" }],
      }),
    );
    const onSelect = vi.fn();
    const onGroupNames = vi.fn();
    const user = userEvent.setup();
    render(
      <InsightsPanel
        {...base}
        onSelect={onSelect}
        onGroupNames={onGroupNames}
        onLoadFiles={vi.fn()}
      />,
    );
    await user.click(screen.getByRole("button", { name: /Explain what I see/ }));
    expect(await screen.findByTestId("graph-summary")).toHaveTextContent("One file by");
    expect(screen.getByText("standard summary")).toBeInTheDocument();
    expect(JSON.parse(String(fetchMock.mock.calls[0]![1]!.body))).toEqual({
      nodes: ["file:1", "person:5"],
      edges: ["e1"],
      communities: base.communities,
    });
    expect(onGroupNames).toHaveBeenCalledWith({ 0: "EPA" });
    await user.click(
      within(screen.getByLabelText("Mentioned items")).getByRole("button", { name: "Smith" }),
    );
    expect(onSelect).toHaveBeenCalledWith("person:5");
  });
  it("ranks people for a question and says whether AI judged them", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      json({
        source: "code",
        leads: [
          {
            key: "person:5",
            label: "Smith",
            score: 0.8,
            links: 3,
            evidence: ['author of "Report"'],
            parts: { judgment: null, connectedness: 1, evidence: 0.2 },
          },
        ],
      }),
    );
    const user = userEvent.setup();
    render(
      <InsightsPanel {...base} onSelect={vi.fn()} onGroupNames={vi.fn()} onLoadFiles={vi.fn()} />,
    );
    await user.type(screen.getByLabelText("Lead question"), "Who wrote the report?");
    await user.click(screen.getByRole("button", { name: "Rank" }));
    const leads = await screen.findByTestId("leads");
    expect(leads).toHaveTextContent("AI judgment unavailable");
    expect(leads).toHaveTextContent('author of "Report"');
  });
  it("asks a question and loads the returned files into the graph", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      json({
        outcome: "answered",
        summary: "Two files.",
        rows: [{ file_id: 7 }, { file_id: 8 }],
        reason: null,
      }),
    );
    const onLoadFiles = vi.fn();
    const user = userEvent.setup();
    render(
      <InsightsPanel
        {...base}
        onSelect={vi.fn()}
        onGroupNames={vi.fn()}
        onLoadFiles={onLoadFiles}
      />,
    );
    await user.type(screen.getByLabelText("Question for the graph"), "files by Smith");
    await user.click(screen.getByRole("button", { name: "Ask" }));
    await waitFor(() => expect(onLoadFiles).toHaveBeenCalledWith(["file:7", "file:8"]));
    expect(await screen.findByText(/Added 2 files to the graph/)).toBeInTheDocument();
  });
});

describe("ReviewQueue (human in the loop)", () => {
  it("sends the verdict by name and shows it", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue(json({ id: 1 }));
    const user = userEvent.setup();
    render(
      <ReviewQueue
        items={[
          {
            a: { id: 1, name: "J. Smith", norm: "smith j", file_count: 2, identity: 4 },
            b: { id: 2, name: "John Smith", norm: "smith john", file_count: 5, identity: 5 },
            p_same: 0.5,
          },
        ]}
      />,
    );
    await user.click(
      screen.getByRole("button", { name: "J. Smith and John Smith are the same person" }),
    );
    expect(await screen.findByText("same person")).toBeInTheDocument();
    expect(JSON.parse(String(fetchMock.mock.calls[0]![1]!.body))).toEqual({
      a: "smith j",
      b: "smith john",
      verdict: "same",
    });
  });
});
