"use client";

import { createContext, type ReactNode, use } from "react";
import type { ClientViewer } from "@/server/auth/viewer";

const ViewerContext = createContext<ClientViewer | null>(null);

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
