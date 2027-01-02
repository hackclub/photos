"use client";

import { QRCodeSVG } from "qrcode.react";
import { Spinner } from "@/components/ui/spinner";

/** What happens to a scan. Every place that takes one says this. */
export const FACE_PRIVACY =
  "We don't keep the pictures and never train AI on them. We save a face template, which is numbers and not a photo, so we can recognise you. You can delete it whenever you like.";

/** The code to point a phone at. It jumps when one connects. */
export function QrPrint({
  url,
  connected,
}: {
  url: string | null;
  connected: boolean;
}) {
  return (
    <div
      data-connected={connected || undefined}
      className="qr-print my-7 flex size-56 items-center justify-center rounded-xl bg-ink"
    >
      {url ? (
        <QRCodeSVG
          value={url}
          size={192}
          level="M"
          bgColor="#f8f4e3"
          fgColor="#141414"
        />
      ) : (
        <Spinner size="lg" />
      )}
    </div>
  );
}
