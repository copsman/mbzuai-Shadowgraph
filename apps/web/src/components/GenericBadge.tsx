import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { GENERIC_TEXT } from "@/lib/labels";

/** The "generic" badge, explained: hover text, a screen-reader explanation and a link to the Help entry (#62). */
export function GenericBadge() {
  return (
    <Badge asChild variant="outline">
      <Link href="/help#generic" title={GENERIC_TEXT}>
        generic<span className="sr-only">: {GENERIC_TEXT}</span>
      </Link>
    </Badge>
  );
}
