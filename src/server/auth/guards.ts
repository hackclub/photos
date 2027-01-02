import "server-only";
import { notFound, redirect } from "next/navigation";
import { getViewer, hasAdminAccess, type Viewer } from "@/server/auth/viewer";
import { AppError } from "@/server/errors";

/** For pages: whoever is signed in, or the sign-in page. */
export async function requireViewer(from?: string): Promise<Viewer> {
  const viewer = await getViewer();
  if (!viewer) {
    const query = from ? `?callbackUrl=${encodeURIComponent(from)}` : "";
    redirect(`/auth/signin${query}`);
  }
  if (viewer.isBanned) redirect("/");
  return viewer;
}

/** For pages only global admins may open. */
export async function requireAdmin(from?: string) {
  const viewer = await requireViewer(from);
  if (!viewer.isGlobalAdmin) redirect("/unauthorized");
  return viewer;
}

export async function requireOrganizer(from?: string) {
  const viewer = await requireViewer(from);
  if (!hasAdminAccess(viewer)) redirect("/unauthorized");
  return viewer;
}

export const orNotFound = <T>(found: Promise<T>) =>
  found.catch((error) => {
    if (error instanceof AppError) notFound();
    throw error;
  });
