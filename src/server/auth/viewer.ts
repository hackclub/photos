import { and, eq, isNull } from "drizzle-orm";
import {
  type PublicUser,
  publicUserColumns,
  toPublicUser,
} from "@/lib/user-display";
import { db } from "@/server/db";
import { users } from "@/server/db/schema";
import { getSessionUserId } from "./session";

/** Who is asking, with the roles they have now rather than at sign-in. */
export type Viewer = PublicUser & {
  email: string;
  hackclubId: string;
  isGlobalAdmin: boolean;
  isBanned: boolean;
  adminEventIds: ReadonlySet<string>;
  adminSeriesIds: ReadonlySet<string>;
};

const TTL_MS = 15_000;
const MAX_ENTRIES = 512;
const recent = new Map<
  string,
  { expires: number; viewer: Promise<Viewer | null> }
>();

async function loadViewer(id: string): Promise<Viewer | null> {
  const user = await db.query.users.findFirst({
    where: and(eq(users.id, id), isNull(users.deletedAt)),
    columns: {
      ...publicUserColumns,
      email: true,
      hackclubId: true,
      isGlobalAdmin: true,
      isBanned: true,
    },
    with: {
      eventAdminRoles: { columns: { eventId: true } },
      seriesAdminRoles: { columns: { seriesId: true } },
    },
  });
  if (!user) return null;
  const { eventAdminRoles, seriesAdminRoles } = user;
  return {
    ...toPublicUser(user),
    email: user.email,
    hackclubId: user.hackclubId,
    isGlobalAdmin: user.isGlobalAdmin,
    isBanned: user.isBanned,
    adminEventIds: new Set(eventAdminRoles.map((role) => role.eventId)),
    adminSeriesIds: new Set(seriesAdminRoles.map((role) => role.seriesId)),
  };
}

export async function getViewerById(id: string): Promise<Viewer | null> {
  const now = Date.now();
  const hit = recent.get(id);
  if (hit && hit.expires > now) return hit.viewer;
  if (recent.size >= MAX_ENTRIES) recent.clear();
  const viewer = loadViewer(id);
  recent.set(id, { expires: now + TTL_MS, viewer });
  viewer.catch(() => recent.delete(id));
  return viewer;
}

export async function getViewer(): Promise<Viewer | null> {
  const id = await getSessionUserId();
  return id ? getViewerById(id) : null;
}

export const hasAdminAccess = (viewer: Viewer) =>
  viewer.isGlobalAdmin ||
  viewer.adminEventIds.size > 0 ||
  viewer.adminSeriesIds.size > 0;

/** What the browser gets to know about whoever is signed in. */
export const toClientViewer = (viewer: Viewer) => ({
  id: viewer.id,
  name: viewer.name,
  handle: viewer.handle,
  slackId: viewer.slackId,
  avatarUrl: viewer.avatarUrl,
  isGlobalAdmin: viewer.isGlobalAdmin,
  hasAdminAccess: hasAdminAccess(viewer),
});

export type ClientViewer = ReturnType<typeof toClientViewer>;

/** Call after changing someone's roles or ban. */
export function forgetViewer(id: string) {
  recent.delete(id);
}
