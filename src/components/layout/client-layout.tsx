"use client";
import dynamic from "next/dynamic";
import { usePathname, useSearchParams } from "next/navigation";
import { GlobalDropzone } from "@/features/uploads/components/global-dropzone";
import { UploadProvider } from "@/features/uploads/components/upload-provider";
import GlobalUploader from "@/features/uploads/components/upload-tray";
import type { SessionUser } from "@/server/auth/session";
import { AppShell } from "./app-shell";
import { AuthProvider } from "./auth-provider";
import { ImageBudgetProvider } from "./image-budget-provider";

const FaceNudge = dynamic(
  () =>
    import("@/features/faces/components/face-nudge").then((m) => m.FaceNudge),
  { ssr: false },
);

export default function ClientLayout({
  children,
  initialSession,
}: {
  children: React.ReactNode;
  initialSession?: SessionUser | null;
}) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const bare =
    pathname?.startsWith("/sign") ||
    pathname?.startsWith("/auth") ||
    pathname?.startsWith("/face-capture") ||
    pathname?.startsWith("/onboarding") ||
    searchParams?.get("mobile") === "1";

  return (
    <AuthProvider initialSession={initialSession}>
      <ImageBudgetProvider>
        <UploadProvider>
          {bare ? (
            <main>{children}</main>
          ) : (
            <>
              <AppShell>{children}</AppShell>
              <GlobalDropzone />
              <GlobalUploader />
              <FaceNudge />
            </>
          )}
        </UploadProvider>
      </ImageBudgetProvider>
    </AuthProvider>
  );
}
