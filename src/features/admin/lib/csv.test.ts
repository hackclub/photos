import { expect, test } from "bun:test";
import { parseTable } from "./csv";

test("reads quotes, commas and line breaks inside of cells", () => {
  const text =
    '\uFEFFName,Admins\r\nHack Night,"U1, U2"\r\n"Say ""hi""","one\ntwo"\r\n';
  expect(parseTable(text)).toEqual([
    { Name: "Hack Night", Admins: "U1, U2" },
    { Name: 'Say "hi"', Admins: "one\ntwo" },
  ]);
});

test("cells pasted from a spreadsheet have tabs between them", () => {
  expect(parseTable("Name\tPlace\nOne, two\tBerlin")).toEqual([
    { Name: "One, two", Place: "Berlin" },
  ]);
});

test("missing cells are empty, and empty lines aren't rows", () => {
  expect(parseTable("A,B\n1\n\n,\n")).toEqual([{ A: "1", B: "" }]);
});
