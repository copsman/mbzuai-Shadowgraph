import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const push = vi.fn();
let pathname = "/";
const setTheme = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push }),
  usePathname: () => pathname,
}));
vi.mock("next-themes", () => ({
  useTheme: () => ({ theme: "light", resolvedTheme: "light", setTheme }),
}));

import { CommandPalette } from "@/components/shell/CommandPalette";
import { SidebarNav } from "@/components/shell/SidebarNav";
import { ThemeToggle } from "@/components/shell/ThemeToggle";
import { OPEN_PALETTE_EVENT, openPalette } from "@/components/shell/palette";
import { TopBar } from "@/components/shell/TopBar";
import { TooltipProvider } from "@/components/ui/tooltip";

beforeEach(() => {
  push.mockReset();
  setTheme.mockReset();
  pathname = "/";
});

describe("SidebarNav", () => {
  it("marks the current section with aria-current", () => {
    pathname = "/people/12";
    render(<SidebarNav />);
    expect(screen.getByRole("link", { name: "People" })).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("link", { name: "Overview" })).not.toHaveAttribute("aria-current");
  });
  it("keeps accessible names when collapsed to icons", () => {
    render(
      <TooltipProvider>
        <SidebarNav collapsed />
      </TooltipProvider>,
    );
    for (const name of ["Overview", "Search files", "People", "Ask a question", "Help"])
      expect(screen.getByRole("link", { name })).toBeInTheDocument();
  });
});

describe("ThemeToggle", () => {
  it("offers light, dark and system and applies the choice", async () => {
    const user = userEvent.setup();
    render(<ThemeToggle />);
    await user.click(screen.getByRole("button", { name: "Change theme" }));
    for (const t of ["Light", "Dark", "System"])
      expect(screen.getByRole("menuitemradio", { name: t })).toBeInTheDocument();
    await user.click(screen.getByRole("menuitemradio", { name: "Dark" }));
    expect(setTheme).toHaveBeenCalledWith("dark");
  });
});

describe("CommandPalette", () => {
  function mockSearch() {
    return vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(
        JSON.stringify({
          files: [{ id: 41, file_name: "water.pdf", title: "Water Quality", file_type: "PDF" }],
          people: [{ id: 7, display_name: "John Smith", file_count: 5 }],
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      ),
    );
  }

  it("opens with Ctrl+K and with the open event", async () => {
    render(<CommandPalette />);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    await userEvent.keyboard("{Control>}k{/Control}");
    expect(await screen.findByRole("dialog", { name: "Jump to" })).toBeInTheDocument();
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    act(() => openPalette());
    expect(await screen.findByRole("dialog")).toBeInTheDocument();
  });

  it("shows live files and people from the server and navigates to the choice", async () => {
    const fetchMock = mockSearch();
    const user = userEvent.setup();
    render(<CommandPalette />);
    act(() => openPalette());
    await user.type(await screen.findByLabelText("Command palette search"), "water");
    expect(await screen.findByText("Water Quality")).toBeInTheDocument();
    expect(screen.getByText("John Smith")).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledWith("/api/search?q=water", expect.anything());
    await user.click(screen.getByText("Water Quality"));
    expect(push).toHaveBeenCalledWith("/files/41");
  });

  it("filters pages and turns the text into a search or a question", async () => {
    mockSearch();
    const user = userEvent.setup();
    render(<CommandPalette />);
    act(() => openPalette());
    const input = await screen.findByLabelText("Command palette search");
    await user.type(input, "help");
    expect(screen.getByRole("option", { name: /Help/ })).toBeInTheDocument();
    expect(screen.queryByRole("option", { name: /^Overview/ })).not.toBeInTheDocument();
    await user.click(screen.getByRole("option", { name: /Ask: “help”/ }));
    expect(push).toHaveBeenCalledWith("/ask?q=help");
  });

  it("switches theme from the palette", async () => {
    const user = userEvent.setup();
    render(<CommandPalette />);
    act(() => openPalette());
    await user.type(await screen.findByLabelText("Command palette search"), "dark");
    await user.click(screen.getByRole("option", { name: /Dark theme/ }));
    expect(setTheme).toHaveBeenCalledWith("dark");
  });
});

describe("TopBar", () => {
  it("has one search entry point, the palette, and no separate file-only search box", async () => {
    const opened = vi.fn();
    window.addEventListener(OPEN_PALETTE_EVENT, opened);
    render(
      <TooltipProvider>
        <TopBar user={null} />
      </TooltipProvider>,
    );
    expect(screen.queryByRole("search")).toBeNull();
    expect(screen.queryByRole("searchbox")).toBeNull();
    expect(screen.queryByLabelText("Search files")).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Search or jump to…" }));
    expect(opened).toHaveBeenCalledTimes(1);
    window.removeEventListener(OPEN_PALETTE_EVENT, opened);
  });
});
