import { notFound } from "next/navigation";

/** So that addresses nobody knows get a "not found" page with the top bar. */
export default function Unknown() {
  notFound();
}
