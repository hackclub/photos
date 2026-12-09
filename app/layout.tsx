import { Analytics } from "@vercel/analytics/next";
import { SpeedInsights } from "@vercel/speed-insights/next";
import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { Suspense } from "react";
import { HiWrenchScrewdriver } from "react-icons/hi2";
import "./globals.css";
import ComingSoon from "@/components/ComingSoon";
import { comingSoon, maintenanceMode } from "@/flags";
import { getSession } from "@/lib/auth";
import { APP_URL } from "@/lib/constants";
import { createOgMetadata } from "@/lib/metadata";
import ClientLayout from "./ClientLayout";

const geist = Geist({ subsets: ["latin"], variable: "--font-geist-sans" });
const geistMono = Geist_Mono({
  subsets: ["latin"],
  variable: "--font-geist-mono",
});

export const metadata: Metadata = {
  ...createOgMetadata({
    title: "Hack Club Photos",
    description: "A place for all Hack Club photos and videos from events",
    path: "/",
    imagePath: new URL("/api/og.png", APP_URL).toString(),
    imageAlt: "Hack Club Photos",
  }),
  metadataBase: new URL(APP_URL),
};
export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const isMaintenanceMode = await maintenanceMode();
  const isComingSoon = await comingSoon();
  const session = await getSession();
  if (isComingSoon) {
    return <ComingSoon />;
  }
  if (isMaintenanceMode) {
    return (
      <html lang="en" className="dark">
        <body className="min-h-screen bg-zinc-950 text-zinc-100 flex items-center justify-center">
          <div className="max-w-2xl w-full text-center px-4">
            <div className="mb-8 flex justify-center">
              <HiWrenchScrewdriver className="w-24 h-24 text-red-600" />
            </div>

            <h1 className="text-5xl md:text-7xl font-bold text-white mb-4">
              Maintenance
            </h1>

            <h2 className="text-2xl font-medium text-zinc-300 mb-8">
              Heidi is cooking sum up!
            </h2>

            <div className="max-w-md mx-auto space-y-4">
              <p className="text-lg text-zinc-400">
                This should not take too long...
              </p>
              <p className="text-base text-zinc-500 italic">
                (Please check back in a bit!)
              </p>
            </div>
          </div>
        </body>
      </html>
    );
  }
  return (
    <html lang="en" className={`dark ${geist.variable} ${geistMono.variable}`}>
      <body className="min-h-screen bg-canvas text-ink">
        <script type="speculationrules" src="/speculation-rules.json" />
        <Suspense fallback={null}>
          <ClientLayout initialSession={session}>{children}</ClientLayout>
        </Suspense>
        <Analytics />
        <SpeedInsights />
      </body>
    </html>
  );
}
