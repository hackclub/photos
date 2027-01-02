import { Analytics } from "@vercel/analytics/next";
import { SpeedInsights } from "@vercel/speed-insights/next";
import type { Metadata } from "next";
import { Figtree, Geist_Mono } from "next/font/google";
import { cookies } from "next/headers";
import type { ReactNode } from "react";
import { preload } from "react-dom";
import "./globals.css";
import { ViewerProvider } from "@/components/layout/viewer-provider";
import {
  asJiggle,
  CALM_SCRIPT,
  DEFAULT_JIGGLE,
  JIGGLE_COOKIE,
} from "@/components/motion/jiggle";
import { StatusCard } from "@/components/ui/status-card";
import { SignOutButton } from "@/features/users/components/sign-out-button";
import { APP_URL } from "@/lib/constants";
import { createOgMetadata } from "@/lib/page-metadata";
import { getViewer, toClientViewer } from "@/server/auth/viewer";
import { comingSoon, maintenanceMode } from "@/server/flags";

const figtree = Figtree({ subsets: ["latin"], variable: "--font-figtree" });
const geistMono = Geist_Mono({
  subsets: ["latin"],
  variable: "--font-geist-mono",
  preload: false,
});

export const metadata: Metadata = {
  ...createOgMetadata({
    title: "Hack Club Photos",
    description: "Photos and videos from Hack Club events",
    path: "/",
    image: "",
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

/** What everybody sees instead of the site, if anything. */
async function closedSign() {
  const [soon, maintenance, viewer] = await Promise.all([
    comingSoon(),
    maintenanceMode(),
    getViewer(),
  ]);
  if (soon) {
    return (
      <StatusCard
        title="Coming soon..."
        description={
          <>
            <p>All the photos from Hack Club events, in one place.</p>
            <p className="mt-2">Ask Deployor if you want to know more! :)</p>
          </>
        }
      />
    );
  }
  if (maintenance) {
    return (
      <StatusCard
        title="Back soon"
        art="heidi"
        description="We're fixing something. Give us a bit."
      />
    );
  }
  return viewer?.isBanned ? (
    <StatusCard
      title="You're banned"
      description="Think that's a mistake? Talk to an admin."
      actions={<SignOutButton />}
    />
  ) : null;
}

export default async function RootLayout({
  children,
}: {
  children: ReactNode;
}) {
  const [closed, viewer, cookie] = await Promise.all([
    closedSign(),
    getViewer(),
    cookies(),
  ]);
  preload("/fonts/shantell-1.woff2", {
    as: "font",
    type: "font/woff2",
    crossOrigin: "anonymous",
  });
  return (
    <html
      lang="en"
      className={`dark ${figtree.variable} ${geistMono.variable}`}
      data-jiggle={asJiggle(cookie.get(JIGGLE_COOKIE)?.value) ?? DEFAULT_JIGGLE}
      // The script below marks it before React is there.
      suppressHydrationWarning
    >
      <head>
        {/* biome-ignore lint/security/noDangerouslySetInnerHtml: our own constant */}
        <script dangerouslySetInnerHTML={{ __html: CALM_SCRIPT }} />
      </head>
      <body className="min-h-dvh bg-canvas text-ink">
        {closed ?? (
          <ViewerProvider viewer={viewer && toClientViewer(viewer)}>
            {children}
          </ViewerProvider>
        )}
        <Analytics />
        <SpeedInsights />
      </body>
    </html>
  );
}
