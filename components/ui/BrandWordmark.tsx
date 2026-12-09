import { cn } from "@/lib/cn";

/** Preserve the artwork's transparent outline and original proportions. */
export function BrandWordmark({
  className,
  decorative = false,
}: {
  className?: string;
  decorative?: boolean;
}) {
  return (
    <img
      src="/brand/wordmark.png"
      alt={decorative ? "" : "Hack Club Photos"}
      width={1200}
      height={594}
      className={cn("block h-auto max-w-full object-contain", className)}
    />
  );
}
