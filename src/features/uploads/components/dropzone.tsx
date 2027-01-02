"use client";

import { useEffect, useEffectEvent, useState } from "react";
import { shock } from "@/components/motion/physics";
import { droppedFiles, FILES_PICKED } from "@/features/uploads/lib/pick";
import { addFiles } from "@/features/uploads/lib/queue";
import { UploadDialog } from "./upload-dialog";

/** An album page says which one it is with `data-upload-album`. */
const openAlbum = () =>
  document.querySelector<HTMLElement>("[data-upload-album]")?.dataset;

/**
 * Drop photos anywhere. With an album open they go in there, and otherwise you
 * get to pick one. The same goes for the ones you pick with "Upload".
 */
export function Dropzone() {
  const [dragging, setDragging] = useState(false);
  const [inHand, setInHand] = useState<File[]>([]);

  const take = useEffectEvent((files: File[]) => {
    const album = openAlbum();
    if (!album?.uploadAlbum) setInHand(files);
    else if (files.length > 0) {
      addFiles(files, album.uploadAlbum, album.uploadAlbumSlug);
    }
  });

  useEffect(() => {
    const stop = new AbortController();
    const { signal } = stop;
    // Going over a child leaves the parent, so count.
    let depth = 0;
    const leave = () => {
      depth = 0;
      setDragging(false);
    };
    const on = <K extends "dragenter" | "dragover" | "dragleave" | "drop">(
      name: K,
      react: (event: DragEvent) => void,
    ) =>
      window.addEventListener(
        name,
        (event) => {
          if (!event.dataTransfer?.types.includes("Files")) return;
          event.preventDefault();
          react(event);
        },
        { signal },
      );
    on("dragenter", () => {
      depth++;
      setDragging(true);
    });
    on("dragover", (event) => {
      if (event.dataTransfer) event.dataTransfer.dropEffect = "copy";
    });
    on("dragleave", () => {
      if (--depth <= 0) leave();
    });
    on("drop", (event) => {
      leave();
      shock({ x: event.clientX, y: event.clientY }, 2.4);
      void droppedFiles(event.dataTransfer).then(take);
    });
    window.addEventListener("blur", leave, { signal });
    window.addEventListener(
      FILES_PICKED,
      (event) => take((event as CustomEvent<File[]>).detail),
      { signal },
    );
    return () => stop.abort();
  }, []);

  return (
    <>
      {dragging ? <Poster album={openAlbum()?.uploadAlbumName} /> : null}
      {inHand.length > 0 ? (
        <UploadDialog files={inHand} onClose={() => setInHand([])} />
      ) : null}
    </>
  );
}

/** The whole window is the target; the page stays visible behind it. */
function Poster({ album }: { album?: string }) {
  return (
    <div
      aria-hidden="true"
      className="scrim pointer-events-none fixed inset-0 z-[100] flex flex-col items-center justify-center bg-black/80 p-6 text-center"
    >
      <p className="lettering text-balance text-4xl text-ink sm:text-5xl">
        Let go!
      </p>
      <p className="mt-2 text-balance text-lg text-ink-2">
        {album ? `They'll go in ${album}` : "You can pick the album after"}
      </p>
    </div>
  );
}
