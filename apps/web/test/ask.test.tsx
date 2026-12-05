import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, expectTypeOf, it, vi } from "vitest";
import type { AskResult } from "@sg/ai";
import { AskPanel, cellText, type AskResponse } from "@/components/AskPanel";

const answered = {
  outcome: "answered",
  blocked_layer: null,
  reason: null,
  sql: "select file_id from v_files limit 2",
  executed_sql: "select file_id from v_files limit 2",
  rows: [
    { file_id: 11, title: "A" },
    { file_id: 12, title: null },
  ],
  row_count: 2,
  summary: "There are 2 files.",
  summary_grounded: true,
  attempts: 1,
  latency_ms: 40,
};
const reply = (body: unknown, status = 200) =>
  vi.spyOn(globalThis, "fetch").mockResolvedValue(
    new Response(JSON.stringify(body), {
      status,
      headers: { "content-type": "application/json" },
    }),
  );

describe("AskPanel", () => {
  it("types the answer as @sg/ai's AskResult plus the route's own fields (checked by pnpm typecheck)", () => {
    expectTypeOf<Omit<AskResponse, "latency_ms" | "error" | "code">>().toEqualTypeOf<AskResult>();
    expectTypeOf<AskResponse["latency_ms"]>().toEqualTypeOf<number>();
    expectTypeOf<AskResponse["blocked_layer"]>().toEqualTypeOf<AskResult["blocked_layer"]>();
  });

  it("formats cells", () => {
    expect(cellText(null)).toBe("—");
    expect(cellText({ a: 1 })).toBe('{"a":1}');
    expect(cellText(3)).toBe("3");
  });

  it("always shows the SQL and the records, with file ids linked", async () => {
    const fetchMock = reply(answered);
    const user = userEvent.setup();
    render(<AskPanel />);
    await user.type(screen.getByLabelText("Your question in plain English"), "how many files?");
    await user.click(screen.getByRole("button", { name: "Ask" }));
    expect(await screen.findByText("There are 2 files.")).toBeInTheDocument();
    expect(screen.getByTestId("sql")).toHaveTextContent("select file_id from v_files");
    expect(screen.getByRole("link", { name: "11" })).toHaveAttribute("href", "/files/11");
    expect(screen.getByText("checked against the rows")).toBeInTheDocument();
    expect(JSON.parse(String(fetchMock.mock.calls[0]![1]!.body))).toEqual({
      question: "how many files?",
    });
  });

  it("explains which safety layer stopped a request", async () => {
    reply({
      ...answered,
      outcome: "blocked",
      blocked_layer: "validator",
      rows: [],
      row_count: 0,
      summary: null,
    });
    const user = userEvent.setup();
    render(<AskPanel />);
    await user.type(screen.getByLabelText("Your question in plain English"), "drop table files");
    await user.click(screen.getByRole("button", { name: "Ask" }));
    expect(await screen.findByTestId("ask-blocked")).toHaveTextContent(/SQL validator/);
  });

  it("runs a question handed over from the command palette exactly once", async () => {
    const fetchMock = reply(answered);
    render(<AskPanel initialQuestion="how many files?" />);
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    expect(screen.getByLabelText("Your question in plain English")).toHaveValue("how many files?");
  });

  it("shows server errors and disables Ask for very short input", async () => {
    reply({ error: "rate limited" }, 429);
    const user = userEvent.setup();
    render(<AskPanel />);
    expect(screen.getByRole("button", { name: "Ask" })).toBeDisabled();
    await user.type(screen.getByLabelText("Your question in plain English"), "why?");
    await user.click(screen.getByRole("button", { name: "Ask" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("rate limited");
  });
});
