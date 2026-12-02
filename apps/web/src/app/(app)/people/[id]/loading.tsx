import { PageSkeleton } from "@/components/PageSkeleton";

// Detail pages only: a loading boundary on the whole shell made some list → detail navigations hang
// (Next.js 15.5 production router; reproduced by tests/e2e/ui.spec.ts "people directory").
export default PageSkeleton;
