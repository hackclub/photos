import "server-only";
import { connect } from "node:http2";
import { and, inArray, isNotNull } from "drizzle-orm";
import { importPKCS8, SignJWT } from "jose";
import { db } from "@/server/db";
import { appSessions } from "@/server/db/schema";
import { logger } from "@/server/logger";
import type { PersonalCategory } from "@/server/slack/preferences";

type Happening = {
  actor: string;
  album: string;
  mediaId: string;
  comment?: string;
};

const { APNS_KEY, APNS_KEY_ID, APNS_TEAM_ID } = process.env;
const TOPIC = process.env.APNS_TOPIC || "com.hackclub.photos";
/** Apple refuses tokens older than an hour, and making them too often. */
const TOKEN_MS = 50 * 60 * 1000;
/** Apple's way of saying that the app is gone from that phone. */
const GONE = ["BadDeviceToken", "Unregistered", "DeviceTokenNotForTopic"];

const SAID: Record<PersonalCategory, string> = {
  mention: "tagged you in a photo",
  comment_on_upload: "commented on your photo",
  comment_on_mention: "commented on a photo of you",
  reply_to_comment: "replied to you",
  like_on_upload: "liked your photo",
  like_on_mention: "liked a photo of you",
  comment_like: "liked your comment",
};

let signed: { token: string; at: number } | null = null;
async function authorization() {
  if (signed && Date.now() - signed.at < TOKEN_MS) return signed.token;
  const key = await importPKCS8(
    (APNS_KEY ?? "").replaceAll("\\n", "\n"),
    "ES256",
  );
  const token = await new SignJWT()
    .setProtectedHeader({ alg: "ES256", kid: APNS_KEY_ID })
    .setIssuer(APNS_TEAM_ID ?? "")
    .setIssuedAt()
    .sign(key);
  signed = { token, at: Date.now() };
  return token;
}

type Message = { pushToken: string; payload: object; thread: string };

async function sendAll(host: string, messages: Message[]) {
  const auth = await authorization();
  const session = connect(host);
  const closed = new Promise<never>((_, reject) => {
    session.on("error", reject);
    session.setTimeout(10_000, () => reject(new Error("Apple didn't answer")));
  });
  const send = ({ pushToken, payload, thread }: Message) =>
    new Promise<string | null>((resolve, reject) => {
      const request = session.request({
        ":method": "POST",
        ":path": `/3/device/${pushToken}`,
        authorization: `bearer ${auth}`,
        "apns-topic": TOPIC,
        "apns-push-type": "alert",
        "apns-collapse-id": thread,
      });
      let status = 0;
      let body = "";
      request.setEncoding("utf8");
      request.on("response", (headers) => {
        status = Number(headers[":status"]);
      });
      request.on("data", (chunk) => {
        body += chunk;
      });
      request.on("error", reject);
      request.on("end", () => {
        if (status === 200) return resolve(null);
        const reason = /"reason":"(\w+)"/.exec(body)?.[1] ?? String(status);
        logger.warn(`Apple refused a notification: ${reason}`);
        resolve(GONE.includes(reason) ? pushToken : null);
      });
      request.end(JSON.stringify(payload));
    });
  try {
    return await Promise.race([closed, Promise.all(messages.map(send))]);
  } finally {
    session.close();
  }
}

/** Without a key from Apple this does nothing. */
export async function push(
  recipients: [userId: string, category: PersonalCategory][],
  { actor, album, mediaId, comment }: Happening,
) {
  if (!APNS_KEY || !APNS_KEY_ID || !APNS_TEAM_ID) return;
  if (recipients.length === 0) return;
  const phones = await db.query.appSessions.findMany({
    where: and(
      inArray(
        appSessions.userId,
        recipients.map(([userId]) => userId),
      ),
      isNotNull(appSessions.pushToken),
    ),
    columns: { userId: true, pushToken: true, pushSandbox: true },
  });
  const categoryOf = new Map(recipients);
  for (const [sandbox, group] of Map.groupBy(phones, (p) => p.pushSandbox)) {
    const messages = group.map(({ userId, pushToken }): Message => {
      const category = categoryOf.get(userId) ?? "mention";
      return {
        pushToken: pushToken ?? "",
        thread: `${category}:${mediaId}`.slice(0, 64),
        payload: {
          aps: {
            alert: {
              title: `${actor} ${SAID[category]}`,
              body: comment && category !== "comment_like" ? comment : album,
            },
            sound: "default",
            "thread-id": mediaId,
          },
          photo: mediaId,
        },
      };
    });
    const host = `https://api.${sandbox ? "sandbox." : ""}push.apple.com`;
    const gone = (await sendAll(host, messages)).filter(
      (token) => token !== null,
    );
    if (gone.length > 0) {
      await db
        .update(appSessions)
        .set({ pushToken: null })
        .where(inArray(appSessions.pushToken, gone));
    }
  }
}
