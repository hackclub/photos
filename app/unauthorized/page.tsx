import Link from "next/link";
import { StatusCard } from "@/components/ui/StatusCard";
import { buttonClass } from "@/components/ui/button-class";

export default function UnauthorizedPage() {
  return (
    <StatusCard
      title="Access denied"
      description="You don't have permission to view this page."
      actions={
        <Link
          prefetch={false}
          href="/"
          className={buttonClass("secondary", "md", "w-full")}
        >
          Go home
        </Link>
      }
    />
  );
}
