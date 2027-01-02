import assert from "node:assert/strict";
import test from "node:test";
import { journeyBetween } from "./flights.ts";

test("pages move the way the tabs are laid out", () => {
  assert.equal(journeyBetween("/", "/events"), "right");
  assert.equal(journeyBetween("/map", "/"), "left");
});

test("albums open out of their card and close back into it", () => {
  assert.equal(journeyBetween("/events", "/events/tokyo"), "in");
  assert.equal(journeyBetween("/", "/events/tokyo"), "in");
  assert.equal(journeyBetween("/events/tokyo", "/events"), "out");
  // Folders live under Albums.
  assert.equal(journeyBetween("/series/hackathons", "/events"), "out");
  assert.equal(journeyBetween("/series/hackathons", "/events/tokyo"), "in");
});

test("everywhere else has no direction", () => {
  assert.equal(journeyBetween("/", "/search"), "beside");
});
