import assert from "node:assert/strict";
import test from "node:test";
import { HEADER_HEIGHT, layoutBlocks } from "./layout.ts";

const items = [
  {
    id: "1",
    width: 1200,
    height: 800,
    mimeType: "image/jpeg",
    takenAt: "2025-01-02",
    uploadedAt: new Date("2026-01-03"),
  },
  {
    id: "2",
    width: 800,
    height: 1200,
    mimeType: "image/jpeg",
    takenAt: "2025-01-01",
    uploadedAt: new Date("2026-01-03"),
  },
];

test("the first photo row starts directly under the combined date/sort toolbar", () => {
  const { blocks } = layoutBlocks(items, 1000, {
    gap: 4,
    grouped: true,
    hideFirstHeader: true,
  });
  assert.equal(blocks[0].type, "row");
  assert.equal(blocks[0].y, 0);
  assert.equal(blocks.filter((b) => b.type === "header").length, 1);
  assert.equal(HEADER_HEIGHT, 32);
});

test("uploaded-date sorting groups by upload date rather than capture date", () => {
  const { blocks } = layoutBlocks(items, 1000, {
    gap: 4,
    grouped: true,
    dateSource: "uploaded",
  });
  const headers = blocks.filter((b) => b.type === "header");
  assert.equal(headers.length, 1);
  assert.equal(headers[0].key, "2026-01-03");
});
