import Link from "next/link";
import { buttonClass } from "@/components/ui/button-class";
import { StatusCard } from "@/components/ui/status-card";

export default function UserNotFound() {
  return (
    <StatusCard
      art="lost"
      title="Nobody here"
      description="Either the name is wrong or their profile is private or gone."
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
