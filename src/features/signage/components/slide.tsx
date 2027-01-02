import { Avatar } from "@/components/ui/avatar";
import { cn } from "@/lib/cn";
import type { QueryOutput } from "@/lib/query";

export type SlidePhoto = QueryOutput<"slides">[number];

/** One photo over the whole screen, with whose it is in the corner. */
export function Slide({
  photo,
  label,
  fill = false,
  onError,
}: {
  photo: SlidePhoto;
  label: string;
  /** Crop it, so there are no bars. */
  fill?: boolean;
  onError?: () => void;
}) {
  const { src, caption, uploadedBy } = photo;
  return (
    <div key={photo.id} className="scrim slow relative size-full">
      <img
        src={src}
        alt={caption ?? ""}
        onError={onError}
        className={cn("size-full", fill ? "object-cover" : "object-contain")}
      />
      <div className="animate-pop absolute bottom-8 left-8 max-w-2xl -rotate-1 rounded-2xl bg-ink px-6 py-4 text-outline">
        {caption ? (
          <p className="lettering mb-2 text-3xl leading-tight">{caption}</p>
        ) : null}
        <p className="flex items-center gap-3 text-lg font-bold">
          <Avatar user={uploadedBy} size="sm" />
          {label} by {uploadedBy.name}
        </p>
      </div>
    </div>
  );
}
