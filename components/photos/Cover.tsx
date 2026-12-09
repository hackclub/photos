import { IconPhotoOff } from "@tabler/icons-react";
import { cn } from "@/lib/cn";
import { Photo } from "./Photo";

const hueFor = (seed: string) => {
  let hash = 0;
  for (const char of seed) hash = (hash * 31 + char.charCodeAt(0)) % 360;
  return hash;
};

/**
 * Cover image for an album or folder card. With no photo it shows a tinted
 * placeholder that says so, instead of an empty box.
 */
export function Cover({
  src,
  alt,
  blurDataURL,
  seed = "",
  compact = false,
  className,
}: {
  src?: string | null;
  alt: string;
  blurDataURL?: string | null;
  seed?: string;
  /** Small thumbnails show only the icon. */
  compact?: boolean;
  className?: string;
}) {
  if (src) {
    return (
      <Photo
        src={src}
        alt={alt}
        blurDataURL={blurDataURL}
        className={cn("size-full", className)}
      />
    );
  }
  const hue = hueFor(seed || alt);
  return (
    <div
      role="img"
      aria-label={`${alt}: no photos yet`}
      className={cn(
        "flex size-full flex-col items-center justify-center gap-1.5 text-ink-3",
        className,
      )}
      style={{
        background: `radial-gradient(90% 100% at 50% 0%, hsl(${hue} 50% 30% / 0.9), transparent 75%), var(--color-surface)`,
      }}
    >
      <IconPhotoOff size={compact ? 18 : 28} stroke={1.5} />
      {compact ? null : <span className="text-xs">No photos yet</span>}
    </div>
  );
}
