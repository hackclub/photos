"use client";

import { createContext, type ReactNode, use } from "react";
import type { ClientViewer } from "@/server/auth/viewer";

const ViewerContext = createContext<ClientViewer | null>(null);

/** Whoever is signed in. The server looks it up for every page. */
export const useViewer = () => use(ViewerContext);

export function ViewerProvider({
  viewer,
  children,
}: {
  viewer: ClientViewer | null;
  children: ReactNode;
}) {
  return <ViewerContext value={viewer}>{children}</ViewerContext>;
}
