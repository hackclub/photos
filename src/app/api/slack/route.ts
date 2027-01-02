import { ensure } from "@/server/errors";
import { publicRoute } from "@/server/http";
import { isFromSlack } from "@/server/slack/api";
import { publishHome, setSlackPreference } from "@/server/slack/preferences";

const MAX_BYTES = 1024 * 1024;

export const POST = publicRoute("Slack request", async ({ request }) => {
  const length = Number(request.headers.get("content-length"));
  ensure(length > 0 && length <= MAX_BYTES, "Payload too large", 413);
  const body = await request.text();
  ensure(isFromSlack(request.headers, body), "Unauthorized", 401);

  const isJson = request.headers.get("content-type")?.includes("json");
  const payload = JSON.parse(
    isJson ? body : (new URLSearchParams(body).get("payload") ?? "{}"),
  );
  if (payload.type === "url_verification") {
    return { challenge: payload.challenge };
  }
  if (payload.event?.type === "app_home_opened" && payload.event.user) {
    await publishHome(payload.event.user);
  }
  const action = payload.type === "block_actions" && payload.actions?.[0];
  if (action?.action_id === "slack_notification_toggle") {
    // Turning it off selects nothing, so only the block says which one it is.
    await setSlackPreference(
      payload.user.id,
      action.block_id,
      Boolean(action.selected_options?.length),
    );
    await publishHome(payload.user.id);
  }
  return { ok: true };
});
