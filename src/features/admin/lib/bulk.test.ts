import { expect, test } from "bun:test";
import { blankRow, changeRow, fillDown, findProblems } from "./bulk";

test("the link follows the name until you write your own", () => {
  let row = changeRow(blankRow(), { name: "Hack Night" });
  expect(row.slug).toBe("hack-night");
  row = changeRow(row, { slug: "mine" });
  expect(changeRow(row, { name: "Other" }).slug).toBe("mine");
});

test("filling down keeps names and links", () => {
  const [a, b, c] = ["a", "b", "c"].map((name) =>
    blankRow({ name, slug: name, description: `about ${name}` }),
  );
  const filled = fillDown([a, b, c], new Set([a.id, c.id]));
  expect(filled.map((row) => row.slug)).toEqual(["a", "b", "c"]);
  expect(filled.map((row) => row.description)).toEqual([
    "about a",
    "about b",
    "about a",
  ]);
  expect(new Set(filled.map((row) => row.id)).size).toBe(3);
});

test("says what's wrong with each row", () => {
  const rows = [
    blankRow(),
    blankRow({ name: "One", slug: "same" }),
    blankRow({ name: "Two", slug: "same" }),
    blankRow({ name: "Three", slug: "old" }),
    blankRow({ name: "Four", slug: "four" }),
  ];
  const problems = findProblems(rows, ["old"]);
  expect(rows.map((row) => problems.get(row.id) ?? null)).toEqual([
    "It needs a name",
    "Two of these have the same link",
    "Two of these have the same link",
    "Another album uses that link",
    null,
  ]);
});
