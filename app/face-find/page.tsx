import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getSession } from "@/lib/auth";
import { getUserContext } from "@/lib/policy";
import { canUsePrivateFaceFind } from "@/lib/private-face-find";
import { FaceFindTool } from "./FaceFindTool";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Find a person | Hack Club Photos",
  robots: { index: false, follow: false },
};

export default async function FaceFindPage() {
  const session = await getSession();
  const user = await getUserContext(session?.id);
  if (!canUsePrivateFaceFind(user)) notFound();
  return <FaceFindTool />;
}
