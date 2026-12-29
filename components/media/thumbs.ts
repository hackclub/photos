"use client";

import { useEffect, useState } from "react";

/** Small copies of photos on this device, made one at a time so that picking
 *  200 of them never fills up the memory. */
let line: Promise<unknown> = Promise.resolve();
const made = new Map<string, Promise<string | null>>();
const byFile = new WeakMap<File, Promise<string | null>>();
const SIZE = 176;

async function shrink(src: string) {
  // Not fetch(): the page's connect-src policy forbids blob: URLs, while an
  // <img> may load them (img-src), so decode through an image element.
  const image = new Image();
  image.decoding = "async";
  image.src = src;
  await image.decode();
  const wide = image.naturalWidth > image.naturalHeight;
  const bitmap = await createImageBitmap(image, {
    ...(wide ? { resizeHeight: SIZE } : { resizeWidth: SIZE }),
    resizeQuality: "medium",
  });
  try {
    const canvas = document.createElement("canvas");
    canvas.width = SIZE;
    canvas.height = SIZE;
    const ctx = canvas.getContext("2d", { alpha: false });
    if (!ctx) return null;
    ctx.drawImage(
      bitmap,
      (SIZE - bitmap.width) / 2,
      (SIZE - bitmap.height) / 2,
    );
    const out = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, "image/jpeg", 0.8),
    );
    return out ? URL.createObjectURL(out) : null;
  } finally {
    bitmap.close();
  }
}

function queue(task: () => Promise<string | null>) {
  const run = line.then(task).catch(() => null);
  line = run;
  return run;
}

/** From a blob: URL that stays valid while it's needed. */
function thumbOf(preview: string) {
  let thumb = made.get(preview);
  if (!thumb) {
    thumb = queue(() => shrink(preview));
    made.set(preview, thumb);
  }
  return thumb;
}

/** From a file someone just picked. Null for videos and HEIC. */
export function thumbOfFile(file: File) {
  let thumb = byFile.get(file);
  if (!thumb) {
    thumb = file.type.startsWith("image/")
      ? queue(async () => {
          const src = URL.createObjectURL(file);
          try {
            return await shrink(src);
          } finally {
            URL.revokeObjectURL(src);
          }
        })
      : Promise.resolve(null);
    byFile.set(file, thumb);
  }
  return thumb;
}

export function useThumb(preview: string, wanted = true) {
  const [thumb, setThumb] = useState<string | null>(null);
  useEffect(() => {
    if (!preview || !wanted) return;
    let gone = false;
    void thumbOf(preview).then((url) => {
      if (!gone) setThumb(url);
    });
    return () => {
      gone = true;
    };
  }, [preview, wanted]);
  return thumb;
}

/** The upload is over and its rows are gone. */
export function forgetThumbs() {
  for (const thumb of made.values()) {
    void thumb.then((url) => url && URL.revokeObjectURL(url));
  }
  made.clear();
}
