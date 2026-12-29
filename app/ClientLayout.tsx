"use client";
import { usePathname, useSearchParams } from "next/navigation";
import GlobalUploader from "@/components/media/GlobalUploader";
import { AuthProvider } from "@/components/providers/AuthProvider";
import { ImageBudgetProvider } from "@/components/providers/ImageBudgetProvider";
import { UploadProvider } from "@/components/providers/UploadProvider";
import { AppShell } from "@/components/shell/AppShell";
import { GlobalDropzone } from "@/components/shell/GlobalDropzone";
import type { SessionUser } from "@/lib/auth";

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
            </>
          )}
        </UploadProvider>
      </ImageBudgetProvider>
    </AuthProvider>
  );
}
