/** The browser takes it from here, so you can go on. */
export function saveFile(url: string) {
  const link = document.createElement("a");
  link.href = url;
  link.download = "";
  link.click();
}
