import Link from "next/link";
import { buttonClass } from "@/components/ui/button-class";
import { StatusCard } from "@/components/ui/status-card";

export default function UnauthorizedPage() {
  return (
    <StatusCard
      art="lost"
      title="You can't go in here"
      description="Ask whoever sent you the link to let you in."
      actions={
        <Link
          prefetch={false}
          href="/"
          className={buttonClass("secondary", "lg")}
        >
          Back to photos
        </Link>
      }
    />
  );
}
