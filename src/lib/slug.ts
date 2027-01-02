const LETTERS: Record<string, string> = {
  ß: "ss",
  æ: "ae",
  œ: "oe",
  ø: "o",
  ł: "l",
  đ: "d",
  ð: "d",
  þ: "th",
  ı: "i",
};

/** What you type in an address box: spaces become dashes as you go. */
export function slugTyping(value: string) {
  return (
    value
      .toLowerCase()
      .replace(/[ßæœøłđðþı]/g, (letter) => LETTERS[letter])
      // é is e plus an accent; drop the accent and keep the e.
      .normalize("NFKD")
      .replace(/[\u0300-\u036f'’]/g, "")
      .replace(/&/g, " and ")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-/, "")
  );
}

/** "Café Über & Co" becomes "cafe-uber-and-co". */
export function slugify(value: string) {
  return slugTyping(value).replace(/-$/, "");
}
