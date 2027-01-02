import Link from "next/link";
import { buttonClass } from "@/components/ui/button-class";
import { StatusCard } from "@/components/ui/status-card";

export default function NotFound() {
  return (
    <StatusCard
      art="lost"
      title="Nothing here"
      description="It got deleted, it moved, or it's private."
      actions={
        <Link
          prefetch={false}
          href="/"
          className={buttonClass("primary", "lg")}
        >
          Back to photos
        </Link>
      }
    />
  );
}
