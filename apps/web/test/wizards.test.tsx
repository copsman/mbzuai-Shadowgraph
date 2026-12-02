import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { FilePicker } from "@/components/scenarios/FilePicker";
import { LeakTrace } from "@/components/scenarios/LeakTrace";
import { AuthorFinder } from "@/components/scenarios/AuthorFinder";

const clues = {
  title: "Exploration Spiral I Acquisition Strategy",
  author: "Mike Hecker",
  last_modified_by: "",
  company: "ESMD",
  software: "microsoft powerpoint",
  created_at: "2004-05-12 14:03",
};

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
    // a fresh Response per call: the wizard also asks for the file's own clue values (#66)
    vi.spyOn(globalThis, "fetch").mockImplementation(async (url) =>
      String(url).startsWith("/api/scenarios/clues") ? json(clues) : json(empty),
    );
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

describe("clue fields show the file's own values (#66)", () => {
  beforeEach(() => vi.restoreAllMocks());
  const initial = { kind: "collection" as const, file_id: 713, label: "Exploration Spiral" };

  it("tells the operator what an empty field stands for, and sends only what they typed", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation(async (url) =>
      String(url).startsWith("/api/scenarios/clues")
        ? json(clues)
        : json({
            input: {},
            candidates: 0,
            sources: [],
            suspects: [],
            timeline: [],
            summary: { summary: "x", source: "template" },
            graph: [],
          }),
    );
    const user = userEvent.setup();
    render(<LeakTrace initial={initial} />);
    expect(fetchMock).toHaveBeenCalledWith("/api/scenarios/clues?file=713", expect.anything());
    const title = screen.getByLabelText("Title");
    await waitFor(() =>
      expect(title).toHaveAccessibleDescription(
        "In the file: Exploration Spiral I Acquisition Strategy",
      ),
    );
    expect(title).toHaveAttribute("placeholder", "Same as the file");
    expect(screen.getByLabelText("Last edited by")).toHaveAccessibleDescription(
      "Not recorded in the file.",
    );
    expect(title).toHaveValue("");
    await user.type(screen.getByLabelText("Organization"), "NASA");
    await user.click(screen.getByRole("button", { name: "Trace the leak" }));
    const [, init] = fetchMock.mock.calls.find(([u]) => String(u) === "/api/scenarios/leak")!;
    // empty fields stay empty, so the server uses the file's own values exactly as before
    expect(JSON.parse(String(init!.body))).toEqual({ file_id: 713, input: { company: "NASA" } });
  });

  it("asks the author search only for the clues it compares", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async () => json(clues));
    render(
      <AuthorFinder initial={{ kind: "collection", file_id: 3301, label: "Taylor-Couette" }} />,
    );
    await waitFor(() =>
      expect(screen.getByLabelText("Organization")).toHaveAccessibleDescription(
        "In the file: ESMD",
      ),
    );
    expect(screen.queryByLabelText("Author")).toBeNull();
    expect(screen.queryByLabelText("Last edited by")).toBeNull();
  });

  it("shows no file values for a copy described by hand", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch");
    render(<LeakTrace initial={{ kind: "described" }} />);
    expect(screen.getByLabelText("Title")).not.toHaveAccessibleDescription(/In the file/);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
