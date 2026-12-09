import { redirect } from "next/navigation";
import { getLatestExport } from "@/app/actions/data-export";
import { getSession } from "@/lib/auth";
import { createPageOgMetadata } from "@/lib/metadata";
import DataExportClient from "./DataExportClient";
export const metadata = createPageOgMetadata("data-export");
export default async function DataExportPage() {
  const session = await getSession();
  if (!session) {
    redirect("/auth/signin");
  }
  const result = await getLatestExport();
  const latestExport = result.success && result.export ? result.export : null;
  return <DataExportClient latestExport={latestExport} />;
}
