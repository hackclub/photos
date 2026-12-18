import { normalizeSlackId } from "@/lib/slack-id";

/** The only account that can see or use the private face-find tool. */
export const PRIVATE_FACE_FIND_SLACK_ID = "U078PH0GBEH";

export function canUsePrivateFaceFind(
  user:
    | { slackId?: string | null; isBanned?: boolean | null }
    | null
    | undefined,
) {
  return Boolean(
    user &&
      !user.isBanned &&
      user.slackId &&
      normalizeSlackId(user.slackId) === PRIVATE_FACE_FIND_SLACK_ID,
  );
}
