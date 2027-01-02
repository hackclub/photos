import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { signage } from "@/server/flags";

export default async function SignageLayout({
  children,
}: {
  children: ReactNode;
}) {
  if (!(await signage())) notFound();
  return children;
}
