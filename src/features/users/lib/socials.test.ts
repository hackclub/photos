import { expect, test } from "bun:test";
import { filledIn, SOCIALS } from "./socials";

const url = (key: string, value: string) =>
  SOCIALS.find((social) => social.key === key)?.url?.(value);

test("links go to the right place, with or without the @", () => {
  expect(url("github", "@zach")).toBe("https://github.com/zach");
  expect(url("tiktok", "zach")).toBe("https://tiktok.com/@zach");
  expect(url("mastodon", "@zach@mastodon.social")).toBe(
    "https://mastodon.social/@zach",
  );
});

test("a website can't be anything but a website", () => {
  expect(url("website", "hackclub.com")).toBe("https://hackclub.com/");
  expect(url("website", "javascript:alert(1)")).toBeUndefined();
  expect(url("mastodon", "just a name")).toBeUndefined();
});

test("empty ones aren't saved", () => {
  expect(filledIn({ github: " zach ", reddit: "  " })).toEqual({
    github: "zach",
  });
});
