/**
 * Rows of a CSV, or of cells pasted from a spreadsheet, by their column names.
 * Cells in quotes can have commas, line breaks and ("") quotes in them.
 */
export function parseTable(text: string): Record<string, string>[] {
  const [first = ""] = text.split("\n", 1);
  const separator = first.includes("\t") ? "\t" : ",";
  const rows: string[][] = [[]];
  let cell = "";
  let quoted = false;
  const endCell = () => {
    rows.at(-1)?.push(cell.trim());
    cell = "";
  };
  for (let i = 0; i < text.length; i++) {
    const letter = text[i];
    if (quoted) {
      if (letter !== '"') cell += letter;
      else if (text[i + 1] === '"') cell += text[++i];
      else quoted = false;
    } else if (letter === '"' && !cell.trim()) {
      cell = "";
      quoted = true;
    } else if (letter === separator) endCell();
    else if (letter === "\n") {
      endCell();
      rows.push([]);
    } else if (letter !== "\r" && letter !== "\uFEFF") cell += letter;
  }
  endCell();
  const [names, ...lines] = rows;
  return lines
    .filter((line) => line.some(Boolean))
    .map((line) =>
      Object.fromEntries(names.map((name, i) => [name, line[i] ?? ""])),
    );
}
