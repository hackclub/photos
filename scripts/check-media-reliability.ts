import { createLimiter } from "../src/lib/concurrency";
import { mediaCachePolicy } from "../src/server/media/cache-policy";

function assert(condition: boolean, message: string) {
  if (!condition) throw new Error(message);
}

for (const visibility of ["unlisted", "auth_required"]) {
  for (const status of [null, "pending", "approved", "rejected"]) {
    assert(
      mediaCachePolicy(visibility, status) === "private, no-store",
      `${visibility}/${status} must not be cached publicly`,
    );
  }
}
assert(
  mediaCachePolicy("public", "approved") === "private, no-store",
  "Moderated media must not be cached publicly",
);
assert(
  mediaCachePolicy("public", null) ===
    "public, max-age=300, stale-while-revalidate=60",
  "Public media must have bounded cache lifetime",
);

const limit = createLimiter(1, 1, "Reliability test", `test-${Date.now()}`);
let release!: () => void;
const gate = new Promise<void>((resolve) => {
  release = resolve;
});
let active = 0;
let peak = 0;
let started = 0;
async function operation() {
  started++;
  active++;
  peak = Math.max(peak, active);
  await gate;
  active--;
}
const first = limit(operation);
const second = limit(operation);
const rejected = await limit(operation).then(
  () => false,
  () => true,
);
assert(rejected, "Overflow must reject rather than queue without bound");
assert(started === 1, "Queued operations must not start reading originals");
release();
await Promise.all([first, second]);
assert(peak === 1 && started === 2, "Processing must respect the active limit");
await limit(async () => {
  throw new Error("expected");
}).catch(() => {});
assert(
  await limit(async () => true),
  "Failed processing must release its slot",
);
console.log(
  "Passed: private/moderated cache policy, bounded queue, deferred work, failure recovery",
);
