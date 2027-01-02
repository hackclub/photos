import { Analytics } from "@vercel/analytics/next";
import { SpeedInsights } from "@vercel/speed-insights/next";
import type { Metadata } from "next";
import { Figtree, Geist_Mono } from "next/font/google";
import { cookies } from "next/headers";
import { Suspense } from "react";
import { preload } from "react-dom";
import "./globals.css";
import ComingSoon from "@/components/layout/coming-soon";
import {
  asJiggle,
  CALM_SCRIPT,
  DEFAULT_JIGGLE,
  JIGGLE_COOKIE,
} from "@/components/motion/jiggle";
import { StatusCard } from "@/components/ui/status-card";
import { comingSoon, maintenanceMode } from "@/server/flags";
import { getSession } from "@/server/auth/session";
import { APP_URL } from "@/lib/constants";
import { createOgMetadata } from "@/lib/page-metadata";
import ClientLayout from "@/components/layout/client-layout";

const figtree = Figtree({ subsets: ["latin"], variable: "--font-figtree" });
const geistMono = Geist_Mono({
  subsets: ["latin"],
  variable: "--font-geist-mono",
  preload: false,
});
const fonts = `dark ${figtree.variable} ${geistMono.variable}`;

export const metadata: Metadata = {
  ...createOgMetadata({
    title: "Hack Club Photos",
    description: "Photos and videos from Hack Club events",
    path: "/",
    imagePath: new URL("/api/og.png", APP_URL).toString(),
    imageAlt: "Hack Club Photos",
  }),
  metadataBase: new URL(APP_URL),
  applicationName: "Hack Club Photos",
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      "max-image-preview": "large",
      "max-snippet": -1,
    },
  },
};
export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const [isMaintenanceMode, isComingSoon, session] = await Promise.all([
    maintenanceMode(),
    comingSoon(),
    getSession(),
  ]);
  const jiggle =
    asJiggle((await cookies()).get(JIGGLE_COOKIE)?.value) ?? DEFAULT_JIGGLE;
  preload("/fonts/shantell-1.woff2", {
    as: "font",
    type: "font/woff2",
    crossOrigin: "anonymous",
  });
  if (isComingSoon || isMaintenanceMode) {
    return (
      <html lang="en" className={fonts}>
        <body className="min-h-dvh bg-canvas text-ink">
          {isComingSoon ? (
            <ComingSoon />
          ) : (
            <StatusCard
              title="Back soon"
              art="heidi"
              description="We're fixing something. Give us a bit."
            />
          )}
        </body>
      </html>
    );
  }
  return (
    <html
      lang="en"
      className={fonts}
      data-jiggle={jiggle}
      // The script below marks it before React is there.
      suppressHydrationWarning
    >
      <head>
        {/* biome-ignore lint/security/noDangerouslySetInnerHtml: our own constant */}
        <script dangerouslySetInnerHTML={{ __html: CALM_SCRIPT }} />
      </head>
      <body className="min-h-screen bg-canvas text-ink">
        <Suspense fallback={null}>
          <ClientLayout initialSession={session}>{children}</ClientLayout>
        </Suspense>
        <Analytics />
        <SpeedInsights />
      </body>
    </html>
  );
}
