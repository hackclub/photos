/** Opens the device's own photo picker. Resolves empty if it's dismissed. */
function pickFiles() {
  return new Promise<File[]>((resolve) => {
    const input = document.createElement("input");
    input.type = "file";
    input.multiple = true;
    input.accept = "image/*,video/*,.heic,.heif";
    // Safari only fires `change` for inputs that are in the page.
    input.hidden = true;
    const done = () => {
      resolve([...(input.files ?? [])]);
      input.remove();
    };
    input.addEventListener("change", done, { once: true });
    input.addEventListener("cancel", done, { once: true });
    document.body.append(input);
    input.click();
  });
}

export const FILES_PICKED = "photos-picked";

/** Pick photos. Where they go is up to the Dropzone. */
export async function pickAndUpload() {
  const files = await pickFiles();
  if (files.length === 0) return;
  window.dispatchEvent(new CustomEvent(FILES_PICKED, { detail: files }));
}

async function filesIn(entry: FileSystemEntry): Promise<File[]> {
  if (entry.isFile) {
    return [
      await new Promise<File>((resolve, reject) =>
        (entry as FileSystemFileEntry).file(resolve, reject),
      ),
    ];
  }
  const reader = (entry as FileSystemDirectoryEntry).createReader();
  const files: File[] = [];
  // It hands them out in batches, and an empty one means that was all.
  for (;;) {
    const batch = await new Promise<FileSystemEntry[]>((resolve, reject) =>
      reader.readEntries(resolve, reject),
    );
    if (batch.length === 0) return files;
    for (const child of batch) files.push(...(await filesIn(child)));
  }
}

/** What was dropped, with everything that's inside of folders. */
export async function droppedFiles(data: DataTransfer | null) {
  const plain = [...(data?.files ?? [])];
  const entries = [...(data?.items ?? [])].flatMap(
    (item) => item.webkitGetAsEntry?.() ?? [],
  );
  if (!entries.some((entry) => entry.isDirectory)) return plain;
  try {
    return (await Promise.all(entries.map(filesIn))).flat();
  } catch {
    return plain;
  }
}
