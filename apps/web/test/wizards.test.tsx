import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { FilePicker } from "@/components/scenarios/FilePicker";
import { LeakTrace } from "@/components/scenarios/LeakTrace";
import { AuthorFinder } from "@/components/scenarios/AuthorFinder";

// Regressions for simulated-user round 3 (#60, #61, #62): all three personas could not find the wizards' file
// search box (no visible label), and the leak wizard could not trace a copy described by its metadata alone.

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

describe("FilePicker", () => {
  beforeEach(() => vi.restoreAllMocks());

  it("labels the search box visibly and searches the collection (#60)", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue(
      json({
        files: [
          { id: 713, file_name: "000727.ppt", title: "Exploration Spiral", file_type: "PPT" },
        ],
      }),
    );
    const onPick = vi.fn();
    const user = userEvent.setup();
    render(<FilePicker onPick={onPick} />);
    const box = screen.getByLabelText("Search the collection by title or file name");
    expect(screen.getByText("Search the collection by title or file name")).toBeVisible();
    await user.type(box, "spiral");
    await user.click(await screen.findByRole("option", { name: /Exploration Spiral/ }));
    expect(onPick).toHaveBeenCalledWith({
      kind: "collection",
      file_id: 713,
      label: "Exploration Spiral",
    });
    expect(String(fetchMock.mock.calls.at(-1)![0])).toContain("q=spiral");
    // the results heading no longer reads "Files", which collided with the "Search files" link
    expect(screen.queryByText("Files", { exact: true })).toBeNull();
  });

  it("offers 'Describe it' only when asked to (#61)", async () => {
    const onPick = vi.fn();
    const user = userEvent.setup();
    const { rerender } = render(<FilePicker onPick={onPick} />);
    expect(screen.queryByRole("tab", { name: "Describe it" })).toBeNull();
    rerender(<FilePicker onPick={onPick} describe="Type what you know." />);
    await user.click(screen.getByRole("tab", { name: "Describe it" }));
    await user.click(screen.getByRole("button", { name: "Describe the leaked copy" }));
    expect(onPick).toHaveBeenCalledWith({ kind: "described" });
  });
});

describe("LeakTrace", () => {
  beforeEach(() => vi.restoreAllMocks());

  it("traces a copy described by its metadata alone, once one field is known (#61)", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue(
      json({
        input: {},
        candidates: 0,
        sources: [],
        suspects: [],
        timeline: [],
        summary: { summary: "Nothing found.", source: "template" },
        graph: [],
      }),
    );
    const user = userEvent.setup();
    render(<LeakTrace />);
    await user.click(screen.getByRole("tab", { name: "Describe it" }));
    await user.click(screen.getByRole("button", { name: "Describe the leaked copy" }));
    expect(screen.getByText("Described")).toBeInTheDocument();
    const trace = screen.getByRole("button", { name: "Trace the leak" });
    expect(trace).toBeDisabled();
    await user.type(screen.getByLabelText("Title"), "Exploration Spiral Acquisition Strategy");
    await user.type(screen.getByLabelText("Organization"), "ESMD");
    expect(trace).toBeEnabled();
    await user.click(trace);
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    const body = JSON.parse(String(fetchMock.mock.calls[0]![1]!.body));
    expect(body.file_id).toBeUndefined();
    expect(body.input).toMatchObject({
      title: "Exploration Spiral Acquisition Strategy",
      company: "ESMD",
    });
  });

  it("opens with a file already chosen when started from a file page (#62)", () => {
    render(
      <LeakTrace initial={{ kind: "collection", file_id: 713, label: "Exploration Spiral" }} />,
    );
    expect(screen.getByText("From the collection")).toBeInTheDocument();
    expect(screen.getByText("Exploration Spiral")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Trace the leak" })).toBeEnabled();
  });
});

describe("LeakTrace results", () => {
  beforeEach(() => vi.restoreAllMocks());
  const empty = {
    input: {},
    candidates: 26,
    sources: [],
    suspects: [],
    timeline: [],
    summary: { summary: "Nothing found.", source: "template" },
    graph: [],
  };

  it("explains an empty trace from a collection file and clears results on 'Choose another' (round 4)", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(json(empty));
    const user = userEvent.setup();
    render(
      <LeakTrace initial={{ kind: "collection", file_id: 713, label: "Exploration Spiral" }} />,
    );
    await user.click(screen.getByRole("button", { name: "Trace the leak" }));
    expect(await screen.findByText(/If the file you chose is the original/)).toBeInTheDocument();
    expect(
      screen.getByText(/26 files compared; 0 had enough evidence to list/),
    ).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /Choose another/ }));
    expect(screen.queryByText(/files compared/)).toBeNull();
  });
});

describe("AuthorFinder", () => {
  it("opens with a file already chosen when started from a file page (#62)", () => {
    render(
      <AuthorFinder initial={{ kind: "collection", file_id: 3301, label: "Taylor-Couette" }} />,
    );
    expect(screen.getByText("Taylor-Couette")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Find likely authors" })).toBeEnabled();
  });
});
