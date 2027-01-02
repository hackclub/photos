import { redirect } from "next/navigation";

/** It lives at the bottom of the settings now. */
export default function DataExportPage() {
  redirect("/settings#data");
}
