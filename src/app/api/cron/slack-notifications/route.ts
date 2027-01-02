import { cronRoute } from "@/server/http";
import { flushNotifications } from "@/server/slack/queue";

export const maxDuration = 60;

export const GET = cronRoute("slack-notifications", 55, () =>
  flushNotifications(),
);
