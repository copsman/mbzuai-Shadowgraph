import type { Metadata } from "next";
import Link from "next/link";
import { headers } from "next/headers";
import "./globals.css";

export const metadata: Metadata = {
  title: "Shadowgraph",
  description: "Finding hidden connections between files from their metadata",
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const user = (await headers()).get("x-sg-user");
  return (
    <html lang="en">
      <body>
        <header className="top">
          <Link href="/" className="brand">
            Shadowgraph
          </Link>
          <nav>
            <Link href="/">Search</Link>
            <Link href="/ask">Ask</Link>
            <Link href="/study">Study</Link>
            <Link href="/about">About</Link>
          </nav>
          {user ? (
            <form action="/api/logout" method="post" className="user">
              {user} ·{" "}
              <button className="secondary" style={{ padding: "2px 8px" }}>
                Sign out
              </button>
            </form>
          ) : null}
        </header>
        <main>{children}</main>
      </body>
    </html>
  );
}
