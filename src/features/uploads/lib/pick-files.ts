/** Opens the device's own photo picker. Resolves empty if it's dismissed. */
export function pickFiles(): Promise<File[]> {
  return new Promise((resolve) => {
    const input = document.createElement("input");
    input.type = "file";
    input.multiple = true;
    input.accept = "image/*,video/*,.heic,.heif";
    // Safari only fires `change` for inputs that are in the page.
    input.hidden = true;
    const done = () => {
      resolve(Array.from(input.files ?? []));
      input.remove();
    };
    input.addEventListener("change", done, { once: true });
    input.addEventListener("cancel", done, { once: true });
    document.body.appendChild(input);
    input.click();
  });
}

export const PICKED_EVENT = "photos-picked";

/**
 * Pick photos, then put them where they belong: in the album that's open, or
 * the one you choose next (see GlobalDropzone).
 */
export async function pickAndUpload() {
  const files = await pickFiles();
  if (files.length === 0) return;
  window.dispatchEvent(new CustomEvent(PICKED_EVENT, { detail: files }));
}
