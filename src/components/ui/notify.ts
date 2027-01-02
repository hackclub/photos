/**
 * A quick word at the bottom of the screen, for when something didn't work.
 * Replaces the browser's own alert box.
 */
export function notify(text: string) {
  document.querySelector(".notice")?.remove();
  const note = document.createElement("p");
  note.className = "notice";
  note.setAttribute("role", "alert");
  note.textContent = text;
  document.body.append(note);
  setTimeout(() => note.remove(), 4500);
}
