import { NextResponse } from "next/server";
import { deleteOnboardingSession, deleteSession } from "@/server/auth/session";
export async function POST() {
  await deleteSession();
  await deleteOnboardingSession();
  return NextResponse.json({ success: true });
}
