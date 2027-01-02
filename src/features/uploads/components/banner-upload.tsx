"use client";

import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/dialog";
import { Problem } from "@/components/ui/field";
import { Spinner } from "@/components/ui/spinner";
import { removeBanner, uploadBanner } from "@/features/albums/actions";
import { useAction } from "@/hooks/use-action";
import { cn } from "@/lib/cn";
import { bannerFileProblem } from "@/lib/media-files";

/** Press it or drop a picture on it. Saved right away. */
export function BannerUpload({
  kind,
  id,
  banner,
}: {
  kind: "event" | "series";
  id: string;
  /** Where it is now, if there is one. */
  banner: string | null;
}) {
  const [shown, setShown] = useState(banner);
  const [over, setOver] = useState(false);
  const [removing, setRemoving] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const [upload, { pending, error }] = useAction(async (file: File) => {
    const problem = bannerFileProblem(file);
    if (problem) return { success: false as const, error: problem };
    const form = new FormData();
    form.set("banner", file);
    const result = await uploadBanner(kind, id, form);
    if (result.success) setShown(URL.createObjectURL(file));
    return result;
  });
  const pick = () => input.current?.click();
  const take = (files: FileList | null | undefined) => {
    if (files?.[0]) void upload(files[0]);
  };

  return (
    <div className="mb-5">
      <input
        ref={input}
        type="file"
        hidden
        accept="image/jpeg,image/png,image/webp,image/gif"
        onChange={(event) => {
          take(event.target.files);
          event.target.value = "";
        }}
      />
      <div
        // Native events: the page has its own drop target for photos.
        ref={(node) => {
          if (!node) return;
          const stop = new AbortController();
          const on = (name: string, react: (event: DragEvent) => void) =>
            node.addEventListener(
              name,
              (event) => {
                event.preventDefault();
                event.stopPropagation();
                react(event as DragEvent);
              },
              { signal: stop.signal },
            );
          on("dragenter", () => setOver(true));
          on("dragover", () => {});
          on("dragleave", () => setOver(false));
          on("drop", (event) => {
            setOver(false);
            take(event.dataTransfer?.files);
          });
          return () => stop.abort();
        }}
        className={cn(
          "relative w-full overflow-hidden rounded-panel bg-surface transition-[background-color,scale] duration-300 ease-spring",
          shown ? "aspect-[8/3]" : "h-28",
          over && "scale-[1.02] bg-raised",
        )}
      >
        {shown ? (
          <img
            src={shown}
            alt="Banner"
            className="pointer-events-none size-full object-cover"
          />
        ) : (
          <button
            type="button"
            onClick={pick}
            disabled={pending}
            className="size-full text-[15px] font-semibold text-ink-2 transition-colors hover:text-ink"
          >
            {over ? "Let go!" : "Add a banner"}
          </button>
        )}
        {pending ? (
          <div className="absolute inset-0 flex items-center justify-center bg-black/60">
            <Spinner />
          </div>
        ) : null}
      </div>
      {shown ? (
        <div className="-mx-3 mt-1 flex">
          <Button size="sm" variant="ghost" onClick={pick} disabled={pending}>
            Change banner
          </Button>
          <Button
            size="sm"
            variant="ghost"
            onClick={() => setRemoving(true)}
            disabled={pending}
          >
            Remove
          </Button>
        </div>
      ) : null}
      <Problem>{error}</Problem>
      {removing ? (
        <ConfirmDialog
          title="Remove the banner?"
          confirm="Remove it"
          cancel="Keep it"
          pending="Removing"
          wait={0}
          onClose={() => setRemoving(false)}
          onConfirm={async () => {
            const result = await removeBanner(kind, id);
            if (result.success) setShown(null);
            return result;
          }}
        >
          You can always add another one.
        </ConfirmDialog>
      ) : null}
    </div>
  );
}
