import assert from "node:assert/strict";
import { test } from "node:test";
import {
  canUsePrivateFaceFind,
  PRIVATE_FACE_FIND_SLACK_ID,
} from "./private-face-find";

test("only the hardcoded Slack ID can use private face find", () => {
  assert.equal(PRIVATE_FACE_FIND_SLACK_ID, "U078PH0GBEH");
  assert.equal(canUsePrivateFaceFind({ slackId: "U078PH0GBEH" }), true);
  assert.equal(canUsePrivateFaceFind({ slackId: " u078ph0gbeh " }), true);
  assert.equal(canUsePrivateFaceFind({ slackId: "U12345678" }), false);
  assert.equal(canUsePrivateFaceFind({ slackId: null }), false);
  assert.equal(canUsePrivateFaceFind(null), false);
  assert.equal(
    canUsePrivateFaceFind({ slackId: "U078PH0GBEH", isBanned: true }),
    false,
  );
});
