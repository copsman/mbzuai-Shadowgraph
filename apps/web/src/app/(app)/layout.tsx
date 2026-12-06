import { cookies, headers } from "next/headers";
import { AppSidebar } from "@/components/shell/AppSidebar";
import { CommandPalette } from "@/components/shell/CommandPalette";
import { TopBar } from "@/components/shell/TopBar";
import { SIDEBAR_COOKIE } from "@/components/shell/nav";

/** Application shell: skip link, sidebar, top bar (breadcrumbs, the "Search or jump to…" palette button, theme, account) and the palette. */
export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const [h, c] = await Promise.all([headers(), cookies()]);
  const user = h.get("x-sg-user");
  const collapsed = c.get(SIDEBAR_COOKIE)?.value === "collapsed";
  return (
    <div className="flex min-h-dvh">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-md focus:bg-primary focus:px-3 focus:py-2 focus:text-sm focus:text-primary-foreground"
      >
        Skip to content
      </a>
      <AppSidebar initialCollapsed={collapsed} />
      <div className="flex min-w-0 flex-1 flex-col">
        <TopBar user={user} />
        <main
          id="main"
          tabIndex={-1}
          className="mx-auto w-full max-w-[1400px] flex-1 px-4 py-6 outline-none md:px-8 md:py-8"
        >
          {children}
        </main>
      </div>
      <CommandPalette />
    </div>
  );
}
