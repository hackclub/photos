import "server-only";
import { sql } from "drizzle-orm";
import { visibleEventIds } from "@/server/auth/permissions";
import { getViewerById, type Viewer } from "@/server/auth/viewer";
import { db } from "@/server/db";
import {
  media,
  mediaComments,
  mediaLikes,
  mediaMentions,
} from "@/server/db/schema";
import { logger } from "@/server/logger";

export type Change = {
  type: "photo" | "like" | "comment" | "tag";
  mediaId: string;
  eventId: string;
  userId: string;
};
type Row = Change & { key: string };

const EVERY_MS = 2000;
/** A slow transaction can show up later than it says it did. */
const LOOK_BACK_MS = 15_000;
const ACCESS_MS = 30_000;

const listeners = new Set<(rows: Row[]) => void>();
let timer: ReturnType<typeof setTimeout> | undefined;
let seen = new Map<string, number>();

async function findChanges(since: Date): Promise<Row[]> {
  const after = sql`${since.toISOString()}::timestamp`;
  const visible = sql`m.blur_status is distinct from 'pending'`;
  const rows = await db.execute<Row>(sql`
    select 'photo' as type, m.id as "mediaId", m.event_id as "eventId",
      m.uploaded_by_id as "userId", 'p' || m.id as key
    from ${media} m where m.uploaded_at > ${after} and ${visible}
    union all
    select 'like', m.id, m.event_id, l.user_id, 'l' || l.id
    from ${mediaLikes} l join ${media} m on m.id = l.media_id
    where l.created_at > ${after} and ${visible}
    union all
    select 'comment', m.id, m.event_id, c.user_id, 'c' || c.id
    from ${mediaComments} c join ${media} m on m.id = c.media_id
    where c.created_at > ${after} and ${visible}
    union all
    select 'tag', m.id, m.event_id, t.user_id, 't' || t.media_id || t.user_id
    from ${mediaMentions} t join ${media} m on m.id = t.media_id
    where t.created_at > ${after} and ${visible}
    limit 1000`);
  return [...rows];
}

/** One small question for everyone who's listening here, not one each. */
async function look(first = false) {
  const now = Date.now();
  try {
    const rows = await findChanges(new Date(now - LOOK_BACK_MS));
    const fresh = rows.filter((row) => !seen.has(row.key));
    seen = new Map([
      ...[...seen].filter(([, at]) => now - at < LOOK_BACK_MS * 2),
      ...rows.map((row): [string, number] => [row.key, now]),
    ]);
    if (fresh.length > 0 && !first) {
      for (const listener of listeners) listener(fresh);
    }
  } catch (error) {
    logger.warn("Looking for changes failed", error);
  }
  if (listeners.size > 0) timer = setTimeout(look, EVERY_MS);
  else timer = undefined;
}

function listen(listener: (rows: Row[]) => void) {
  listeners.add(listener);
  if (!timer) {
    seen = new Map();
    timer = setTimeout(() => {}, 0);
    void look(true);
  }
  return () => listeners.delete(listener);
}

/** What changes in the albums this person may see, as server-sent events. */
export function liveChanges(viewer: Viewer, signal: AbortSignal, ms: number) {
  const encoder = new TextEncoder();
  let stop = () => {};
  return new ReadableStream<Uint8Array>({
    async start(controller) {
      const write = (text: string) => controller.enqueue(encoder.encode(text));
      const access = async () => {
        const current = await getViewerById(viewer.id);
        if (!current || current.isBanned) return null;
        const rows = await visibleEventIds(current);
        return new Set(rows.map((row) => row.id));
      };
      let visible = (await access()) ?? new Set<string>();
      if (signal.aborted) return controller.close();

      const unlisten = listen((rows) => {
        const mine = rows
          .filter((row) => visible.has(row.eventId))
          .map(({ key, ...change }) => change);
        if (mine.length > 0) write(`data: ${JSON.stringify(mine)}\n\n`);
      });
      // Also keeps the connection open, because something goes over it.
      const check = setInterval(async () => {
        const next = await access().catch(() => visible);
        if (!next) return stop();
        visible = next;
        if (!signal.aborted) write(": still here\n\n");
      }, ACCESS_MS);
      const end = setTimeout(() => stop(), ms);
      stop = () => {
        stop = () => {};
        unlisten();
        clearInterval(check);
        clearTimeout(end);
        try {
          controller.close();
        } catch {}
      };
      signal.addEventListener("abort", () => stop(), { once: true });
      write("retry: 1000\n\n");
    },
    cancel: () => stop(),
  });
}
