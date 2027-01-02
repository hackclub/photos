import { expect, test } from "bun:test";
import { sanitize } from "./messages";

test("text from people can't ping anyone or break out of a link", () => {
  expect(sanitize("<!channel> hi <@U123> and <#C1|general>")).toBe(
    "[redacted] hi [redacted] and [redacted]",
  );
  expect(sanitize("@here @everyone")).toBe("[redacted] [redacted]");
  expect(sanitize("a|b> & <c\n")).toBe("a|b &amp; c");
});
