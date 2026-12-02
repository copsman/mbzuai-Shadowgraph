import Link from "next/link";
import { cn } from "@/lib/utils";

/** Logo mark: three linked nodes (the product in one glyph). */
export function BrandMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={cn("size-6", className)} aria-hidden>
      <rect width="24" height="24" rx="6" className="fill-primary" />
      <path
        d="M7 16.5 12 7.5l5 9"
        className="stroke-primary-foreground"
        strokeWidth="1.6"
        fill="none"
      />
      <circle cx="12" cy="7.5" r="2.1" className="fill-primary-foreground" />
      <circle cx="7" cy="16.5" r="2.1" className="fill-primary-foreground" />
      <circle cx="17" cy="16.5" r="2.1" className="fill-primary-foreground" />
    </svg>
  );
}

export function Brand({ collapsed = false }: { collapsed?: boolean }) {
  return (
    <Link
      href="/"
      className="flex items-center gap-2.5 rounded-md px-1 py-1 font-semibold tracking-tight"
    >
      <BrandMark />
      <span className={cn("text-[15px]", collapsed && "sr-only")}>Shadowgraph</span>
    </Link>
  );
}
