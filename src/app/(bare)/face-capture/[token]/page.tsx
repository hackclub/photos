import type { Metadata } from "next";
import { PhoneFaceCapture } from "@/features/faces/components/phone-face-capture";

export const metadata: Metadata = {
  title: "Face setup | Hack Club Photos",
  robots: { index: false, follow: false },
};

export default async function FaceCapturePage({
  params,
}: PageProps<"/face-capture/[token]">) {
  const { token } = await params;
  return <PhoneFaceCapture token={token} />;
}
