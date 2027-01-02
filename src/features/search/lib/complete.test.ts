import { expect, test } from "bun:test";
import { complete, optionsFor, remoteKind, spotAt } from "./complete";

const suggestion = { value: "Hack Night", label: "Hack Night" };

test("knows which operator you're filling in", () => {
  const spot = spotAt("sunset from:@to cats", 15);
  expect(spot.operator?.key).toBe("from");
  expect(spot.partial).toBe("@to");
  expect(remoteKind(spot)).toBe("person");
  expect(remoteKind(spotAt("sunset", 6))).toBeNull();
});

test("an empty box offers recent searches, then every filter", () => {
  const options = optionsFor("", spotAt("", 0), [], ["cats"]);
  expect(options[0]).toEqual({ kind: "recent", query: "cats" });
  expect(options[1]).toMatchObject({ kind: "operator" });
});

test("a word offers the filters that start like it", () => {
  const options = optionsFor("or", spotAt("or", 2), [], []);
  expect(options).toHaveLength(1);
  expect(options[0]).toMatchObject({ operator: { key: "orientation" } });
});

test("picking something replaces only the word you're in", () => {
  const input = "sunset in:ha cats";
  const option = { kind: "value" as const, key: "in" as const, suggestion };
  const { text, caret } = complete(input, spotAt(input, 12), option);
  expect(text).toBe('sunset in:"Hack Night" cats');
  expect(text.slice(0, caret)).toBe('sunset in:"Hack Night" ');
});
