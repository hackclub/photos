import { createHmac, timingSafeEqual } from "node:crypto";

export type SlackBlock = Record<string, unknown>;

const MAX_AGE_SECONDS = 5 * 60;

export async function callSlack<T = object>(method: string, body: object) {
  const token = process.env.SLACK_BOT_TOKEN;
  if (!token) throw new Error("SLACK_BOT_TOKEN is not set");
  const response = await fetch(`https://slack.com/api/${method}`, {
    method: "POST",
    headers: {
      authorization: `Bearer ${token}`,
      "content-type": "application/json; charset=utf-8",
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(15_000),
  });
  const result = (await response.json()) as T & { ok: boolean; error?: string };
  if (!result.ok) throw new Error(result.error ?? `Slack ${method} failed`);
  return result;
}

export function isFromSlack(headers: Headers, body: string) {
  const secret = process.env.SLACK_SIGNING_SECRET;
  const timestamp = headers.get("x-slack-request-timestamp");
  const age = Math.abs(Date.now() / 1000 - Number(timestamp));
  if (!secret || !timestamp || !(age <= MAX_AGE_SECONDS)) return false;
  const expected = Buffer.from(
    `v0=${createHmac("sha256", secret).update(`v0:${timestamp}:${body}`).digest("hex")}`,
  );
  const given = Buffer.from(headers.get("x-slack-signature") ?? "");
  return given.length === expected.length && timingSafeEqual(given, expected);
}
