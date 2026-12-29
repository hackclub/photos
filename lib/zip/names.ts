import { safeFilename } from "@/lib/safe-filename";

/**
 * Where each file goes in the zip. Cameras reuse names, so when there are two
 * IMG_0001.jpg they get their id too, or one would overwrite the other.
 */
export function zipNames(
  files: { id: string; filename: string; mimeType: string }[],
  folder = "",
) {
  const pathOf = (file: (typeof files)[number]) =>
    `${folder}${file.mimeType.startsWith("video/") ? "videos" : "photos"}/${safeFilename(file.filename)}`;
  const seen = new Map<string, number>();
  for (const file of files) {
    const key = pathOf(file).toLowerCase();
    seen.set(key, (seen.get(key) ?? 0) + 1);
  }
  return new Map(
    files.map((file) => {
      const path = pathOf(file);
      if (seen.get(path.toLowerCase()) === 1) return [file.id, path];
      const dot = path.lastIndexOf(".");
      const cut = dot > path.lastIndexOf("/") + 1 ? dot : path.length;
      return [file.id, `${path.slice(0, cut)} ${file.id}${path.slice(cut)}`];
    }),
  );
}
