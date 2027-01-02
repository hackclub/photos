import assert from "node:assert/strict";
import test from "node:test";
import { withoutLocation } from "./without-location";

test("removes every trace of where a photo was taken", () => {
  assert.deepEqual(
    withoutLocation({
      Make: "Apple",
      GPSLatitude: 1,
      latitude: 2,
      clientExif: { longitude: 3, ISO: 80, location: { a: 1 } },
    }),
    { Make: "Apple", clientExif: { ISO: 80 } },
  );
});
