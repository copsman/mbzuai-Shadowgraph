import { redirect } from "next/navigation";

/** The About content moved into the operator guide. */
export default function About() {
  redirect("/help#about");
}
