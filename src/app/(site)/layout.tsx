import dynamic from "next/dynamic";
import type { ReactNode } from "react";
import { AppShell } from "@/components/layout/app-shell";
import { Dropzone } from "@/features/uploads/components/dropzone";
import { UploadTray } from "@/features/uploads/components/upload-tray";
import { getViewer } from "@/server/auth/viewer";

const FaceNudge = dynamic(() =>
  import("@/features/faces/components/face-nudge").then(
    (module) => module.FaceNudge,
  ),
);

export default async function SiteLayout({
  children,
}: {
  children: ReactNode;
}) {
  const viewer = await getViewer();
  return (
    <>
      <AppShell>{children}</AppShell>
      {viewer ? (
        <>
          <Dropzone />
          <UploadTray />
          <FaceNudge />
        </>
      ) : null}
    </>
  );
}
