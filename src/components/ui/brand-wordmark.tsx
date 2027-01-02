import { cn } from "@/lib/cn";

export function BrandWordmark({
  className,
  decorative = false,
}: {
  className?: string;
  decorative?: boolean;
}) {
  return (
    <img
      src="/brand/wordmark.webp"
      alt={decorative ? "" : "Hack Club Photos"}
      width={384}
      height={190}
      className={cn("block h-auto max-w-full object-contain", className)}
    />
  );
}
