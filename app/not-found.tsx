import Link from "next/link";
import { buttonClass } from "@/components/ui/button-class";

export default function NotFound() {
  return (
    <div className="mx-auto flex min-h-[70dvh] max-w-sm flex-col items-center justify-center px-6 text-center">
      <p className="text-sm font-medium text-ink-3">404</p>
      <h1 className="mt-1 text-xl font-semibold tracking-tight text-ink">
        Page not found
      </h1>
      <p className="mt-2 text-sm text-ink-2">
        It may have been moved, deleted, or you may not have access.
      </p>
      <Link
        prefetch={false}
        href="/"
        className={buttonClass("secondary", "md", "mt-6")}
      >
        Back to photos
      </Link>
    </div>
  );
}
