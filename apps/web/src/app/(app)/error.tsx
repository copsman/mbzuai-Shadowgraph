"use client";

import { AlertTriangle } from "lucide-react";
import { Button } from "@/components/ui/button";

export default function ErrorPage({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <div
      role="alert"
      className="mx-auto flex max-w-lg flex-col items-center gap-3 py-16 text-center"
    >
      <AlertTriangle className="size-8 text-destructive" aria-hidden />
      <h1 className="text-xl font-semibold">Something went wrong</h1>
      <p className="text-sm text-muted-foreground">
        The page could not be loaded. Try again; if it keeps failing, note the reference below for
        the administrator.
      </p>
      {error.digest ? (
        <code className="rounded bg-muted px-2 py-1 text-xs">ref {error.digest}</code>
      ) : null}
      <Button onClick={reset}>Try again</Button>
    </div>
  );
}
