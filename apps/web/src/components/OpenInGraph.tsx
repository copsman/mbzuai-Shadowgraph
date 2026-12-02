import Link from "next/link";
import { Network } from "lucide-react";
import { Button } from "@/components/ui/button";

/** Opens an item in the link-analysis workspace. */
export function OpenInGraph({ node }: { node: string }) {
  return (
    <Button asChild variant="outline" size="sm">
      <Link href={`/graph?node=${encodeURIComponent(node)}`}>
        <Network className="size-4" aria-hidden />
        Open in link analysis
      </Link>
    </Button>
  );
}
