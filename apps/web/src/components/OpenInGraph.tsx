import Link from "next/link";
import { Network } from "lucide-react";
import { Button } from "@/components/ui/button";

/** Jump from any entity page to its neighbourhood (the link-analysis workspace extends this). */
export function OpenInGraph({ node }: { node: string }) {
  return (
    <Button asChild variant="outline" size="sm">
      <Link href={`#graph`} data-node={node}>
        <Network className="size-4" aria-hidden />
        Show neighbourhood
      </Link>
    </Button>
  );
}
