/**
 * A quick word at the bottom of the screen. It's a popover, so that it shows up
 * over open dialogs too.
 */
export function notify(text: string) {
  document.querySelector(".notice")?.remove();
  const note = document.createElement("p");
  note.className = "notice";
  note.popover = "manual";
  note.setAttribute("role", "alert");
  note.textContent = text;
  document.body.append(note);
  note.showPopover();
  setTimeout(() => note.remove(), 4500);
}
