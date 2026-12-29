"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { shock } from "@/components/motion/physics";
import { useAuth } from "@/components/providers/AuthProvider";
import { useUpload } from "@/components/providers/UploadProvider";
import { PICKED_EVENT } from "@/lib/media/pick-files";
import { UploadDialog } from "./UploadDialog";

const hasFiles = (event: DragEvent) =>
  Array.from(event.dataTransfer?.types ?? []).includes("Files");

function readEntries(reader: FileSystemDirectoryReader) {
  return new Promise<FileSystemEntry[]>((resolve, reject) =>
    reader.readEntries(resolve, reject),
  );
}

async function collectEntry(entry: FileSystemEntry, out: File[]) {
  if (entry.isFile) {
    const file = await new Promise<File>((resolve, reject) =>
      (entry as FileSystemFileEntry).file(resolve, reject),
    );
    out.push(file);
    return;
  }
  const reader = (entry as FileSystemDirectoryEntry).createReader();
  // readEntries returns results in batches until it yields an empty list.
  for (;;) {
    const batch = await readEntries(reader);
    if (batch.length === 0) break;
    for (const child of batch) await collectEntry(child, out);
  }
}

/** Files from a drop, including everything inside dropped folders. */
async function filesFromDrop(
  items: DataTransferItemList | undefined,
  fallback: File[],
) {
  if (!items) return fallback;
  const entries = Array.from(items)
    .filter((item) => item.kind === "file")
    .map((item) => item.webkitGetAsEntry?.())
    .filter((entry): entry is FileSystemEntry => Boolean(entry));
  if (!entries.some((entry) => entry.isDirectory)) return fallback;
  const out: File[] = [];
  try {
    for (const entry of entries) await collectEntry(entry, out);
  } catch {
    return fallback;
  }
  return out;
}

/**
 * Drop photos anywhere in the app. On an album page (one that renders
 * `data-upload-album="<id>"`) they go straight into that album; elsewhere the
 * upload dialog opens so the user can pick an album.
 */
export function GlobalDropzone() {
  const { user } = useAuth();
  const { addFiles } = useUpload();
  const [dragging, setDragging] = useState(false);
  const [pending, setPending] = useState<File[] | null>(null);
  const depth = useRef(0);

  const handleFiles = useCallback(
    (files: File[]) => {
      if (files.length === 0) return;
      const albumId = document
        .querySelector("[data-upload-album]")
        ?.getAttribute("data-upload-album");
      if (albumId) addFiles(files, albumId);
      else setPending(files);
    },
    [addFiles],
  );

  // "Upload" in the bar picks files; where they go is decided the same way.
  useEffect(() => {
    const onPicked = (event: Event) =>
      handleFiles((event as CustomEvent<File[]>).detail);
    window.addEventListener(PICKED_EVENT, onPicked);
    return () => window.removeEventListener(PICKED_EVENT, onPicked);
  }, [handleFiles]);

  useEffect(() => {
    if (!user) return;
    const reset = () => {
      depth.current = 0;
      setDragging(false);
    };
    const onEnter = (event: DragEvent) => {
      if (!hasFiles(event)) return;
      event.preventDefault();
      depth.current += 1;
      setDragging(true);
    };
    const onOver = (event: DragEvent) => {
      if (!hasFiles(event)) return;
      event.preventDefault();
      if (event.dataTransfer) event.dataTransfer.dropEffect = "copy";
    };
    const onLeave = (event: DragEvent) => {
      if (!hasFiles(event)) return;
      depth.current = Math.max(0, depth.current - 1);
      if (depth.current === 0) setDragging(false);
    };
    const onDrop = (event: DragEvent) => {
      if (!hasFiles(event)) return;
      event.preventDefault();
      reset();
      shock({ x: event.clientX, y: event.clientY }, 2.4);
      const dropped = Array.from(event.dataTransfer?.files ?? []);
      void filesFromDrop(event.dataTransfer?.items, dropped).then(handleFiles);
    };
    window.addEventListener("dragenter", onEnter);
    window.addEventListener("dragover", onOver);
    window.addEventListener("dragleave", onLeave);
    window.addEventListener("drop", onDrop);
    window.addEventListener("blur", reset);
    return () => {
      window.removeEventListener("dragenter", onEnter);
      window.removeEventListener("dragover", onOver);
      window.removeEventListener("dragleave", onLeave);
      window.removeEventListener("drop", onDrop);
      window.removeEventListener("blur", reset);
    };
  }, [user, handleFiles]);

  if (!user) return null;
  return (
    <>
      {dragging ? <DropPoster /> : null}
      {pending ? (
        <UploadDialog files={pending} onClose={() => setPending(null)} />
      ) : null}
    </>
  );
}

/** The whole window is the target; the page stays visible behind it. */
function DropPoster() {
  const [album, setAlbum] = useState<string | null>(null);
  useEffect(() => {
    setAlbum(
      document
        .querySelector("[data-upload-album]")
        ?.getAttribute("data-upload-album-name") ?? null,
    );
  }, []);
  return (
    <div
      aria-hidden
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
