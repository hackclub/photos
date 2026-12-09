import Link from "next/link";
import { buttonClass } from "@/components/ui/button-class";
import { StatusCard } from "@/components/ui/StatusCard";

export default function UserNotFound() {
  return (
    <StatusCard
      title="User not found"
      description="This profile is not available. The account may have been deleted or the username is incorrect."
      actions={
        <Link prefetch={false} href="/" className={buttonClass("secondary")}>
          Back to photos
        </Link>
      }
    />
  );
}
