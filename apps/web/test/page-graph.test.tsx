import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { EXPLAIN_FAILED } from "@/lib/useEdgeExplanation";

// The small neighbourhood graph on file, person and hub pages. Cytoscape is replaced by a stub that records its
// tap handlers, so the test can "click" a link the way the canvas would.
type Tap = (evt: { target: { data: () => unknown } }) => Promise<void> | void;
const taps: Record<string, Tap> = {};
vi.mock("cytoscape", () => ({
  default: () => ({
    on: (_event: string, selector: string, fn: Tap) => {
      taps[selector] = fn;
    },
    destroy: () => {},
    getElementById: () => ({ data: () => "label" }),
  }),
}));

const { default: Graph } = await import("@/components/Graph");

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const edgeInfo = (explanation: string | null, explanation_source: string | null = null) => ({
  id: 5,
  rule: "authored_by",
  source_label: "report.doc",
  target_label: "Smith",
  generic: false,
  evidence: { fields: [{ file_id: 1, field: "author", value: "Smith" }] },
  explanation,
  explanation_source,
});

async function openEdge(explainReply: () => Promise<Response>) {
  const fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
    const url = String(input);
    if (url.startsWith("/api/graph")) return json({ nodes: [], edges: [] });
    if (url === "/api/edges/5") return json(edgeInfo(null));
    if (url === "/api/edges/5?explain=1") return explainReply();
    throw new Error(`unexpected ${url}`);
  });
  render(<Graph start="file:1" />);
  await screen.findByText(/^0 nodes, 0 links$/);
  await act(async () => {
    await taps.edge!({
      target: {
        data: () => ({
          id: "e5",
          source: "file:1",
          target: "person:2",
          rule: "authored_by",
          generic: false,
          edge_id: 5,
        }),
      },
    });
  });
  return fetchMock;
}

beforeEach(() => {
  for (const k of Object.keys(taps)) delete taps[k];
});

describe("Graph (page neighbourhood)", () => {
  it("frees the Explain button and says so when the request fails (regression: stuck on Explaining…)", async () => {
    let fail = true;
    await openEdge(async () => {
      if (fail) throw new TypeError("Failed to fetch");
      return json(edgeInfo('report.doc lists "Smith" as its author.', "template"));
    });
    const user = userEvent.setup();
    const button = screen.getByRole("button", { name: /Explain in plain English/ });
    await user.click(button);
    expect(await screen.findByRole("alert")).toHaveTextContent(EXPLAIN_FAILED);
    expect(button).toBeEnabled();
    expect(button).toHaveTextContent("Explain in plain English");

    fail = false;
    await user.click(button);
    expect(await screen.findByTestId("explanation")).toHaveTextContent(
      'report.doc lists "Smith" as its author. (written from the evidence fields by a fixed template)',
    );
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("shows an error when the server answers without an explanation", async () => {
    await openEdge(async () => json({ ...edgeInfo(null), error: "explanation unavailable" }));
    await userEvent.setup().click(screen.getByRole("button", { name: /Explain in plain English/ }));
    expect(await screen.findByRole("alert")).toHaveTextContent(EXPLAIN_FAILED);
    await waitFor(() =>
      expect(screen.getByRole("button", { name: /Explain in plain English/ })).toBeEnabled(),
    );
  });

  it("clears the error when another link is clicked", async () => {
    await openEdge(async () => json({}, 500));
    await userEvent.setup().click(screen.getByRole("button", { name: /Explain in plain English/ }));
    await screen.findByRole("alert");
    await act(async () => {
      await taps.edge!({
        target: {
          data: () => ({
            id: "id1-2",
            source: "person:1",
            target: "person:2",
            rule: "same_person",
            generic: false,
            edge_id: null,
          }),
        },
      });
    });
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
});
