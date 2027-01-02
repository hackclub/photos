import { and, eq, inArray, notInArray } from "drizzle-orm";
import type { PgColumn } from "drizzle-orm/pg-core";
import { z } from "zod";
import { deleteFaceData } from "@/features/users/deletion";
import { db } from "@/server/db";
import {
  apiKeys,
  blurRequests,
  commentLikes,
  dataExports,
  eventAdmins,
  eventParticipants,
  events,
  media,
  mediaComments,
  mediaLikes,
  mediaMentions,
  pendingEventAdmins,
  pendingMediaOwnership,
  pendingSeriesAdmins,
  reports,
  series,
  seriesAdmins,
  shareLinks,
  users,
} from "@/server/db/schema";
import { ensure } from "@/server/errors";

/**
 * Which columns say "this is theirs". With `per`, someone can only have one of
 * these for each of those, so what the target has already stays as it is.
 */
type Claim = { owner: PgColumn; per?: PgColumn };

const MOVES = {
  likes: [{ owner: mediaLikes.userId, per: mediaLikes.mediaId }],
  comments: [{ owner: mediaComments.userId }],
  commentLikes: [{ owner: commentLikes.userId, per: commentLikes.commentId }],
  reports: [{ owner: reports.reporterId }, { owner: reports.resolvedById }],
  blurRequests: [
    { owner: blurRequests.requesterId, per: blurRequests.mediaId },
    { owner: blurRequests.resolvedById },
  ],
  shareLinks: [{ owner: shareLinks.createdById }],
  apiKeys: [{ owner: apiKeys.userId }],
  dataExports: [{ owner: dataExports.userId }],
  adminRoles: [
    { owner: eventAdmins.userId, per: eventAdmins.eventId },
    { owner: seriesAdmins.userId, per: seriesAdmins.seriesId },
  ],
  createdEvents: [{ owner: events.createdById }],
  createdSeries: [{ owner: series.createdById }],
  pendingGrants: [
    { owner: pendingMediaOwnership.previousOwnerId },
    { owner: pendingMediaOwnership.createdById },
    { owner: pendingMediaOwnership.resolvedById },
    { owner: pendingSeriesAdmins.grantedById },
    { owner: pendingSeriesAdmins.claimedById },
    { owner: pendingEventAdmins.grantedById },
    { owner: pendingEventAdmins.claimedById },
  ],
} satisfies Record<string, Claim[]>;

const moveNames = Object.keys(MOVES) as (keyof typeof MOVES)[];
export type MergeMove = keyof typeof MOVES;

const profileFields = [
  "name",
  "preferredName",
  "handle",
  "bio",
  "socialLinks",
  "storageLimit",
] as const;
export type MergeField = (typeof profileFields)[number];

const albumIds = z.array(z.guid()).max(5000).default([]);

export const mergeInput = z
  .object({
    sourceId: z.guid(),
    targetId: z.guid(),
    uploadsIn: albumIds,
    mentionsIn: albumIds,
    attendanceIn: albumIds,
    move: z.array(z.enum(moveNames)).default([]),
    /** Parts of the source's profile that replace the target's. */
    profile: z.array(z.enum(profileFields)).default([]),
    /** What signing in with the source does from now on. */
    login: z.enum(["keep", "notify", "alias"]),
    scrubSource: z.boolean().default(false),
  })
  .refine((input) => input.sourceId !== input.targetId, {
    error: "Choose two different users",
  })
  .refine((input) => !input.scrubSource || input.login === "alias", {
    error: "Source profile can only be scrubbed when alias login is enabled",
  });
export type MergeInput = z.input<typeof mergeInput>;

type Transaction = Parameters<Parameters<typeof db.transaction>[0]>[0];

async function move(
  tx: Transaction,
  { owner, per }: Claim,
  sourceId: string,
  targetId: string,
  where?: ReturnType<typeof and>,
) {
  const { table } = owner;
  const key = Object.entries(table).find(([, column]) => column === owner)?.[0];
  if (!key) throw new Error("Unknown column");
  const alreadyThere = per
    ? notInArray(
        per,
        tx.select({ id: per }).from(table).where(eq(owner, targetId)),
      )
    : undefined;
  await tx
    .update(table)
    .set({ [key]: targetId })
    .where(and(eq(owner, sourceId), alreadyThere, where));
}

const findAccount = (id: string) =>
  db.query.users.findFirst({ where: eq(users.id, id) });

/** Moves what was picked from one account to another, all of it or nothing. */
export async function mergeAccounts(input: z.output<typeof mergeInput>) {
  const { sourceId, targetId } = input;
  const [source, target] = await Promise.all([
    findAccount(sourceId),
    findAccount(targetId),
  ]);
  ensure(source && target, "User not found");

  await db.transaction(async (tx) => {
    const within = (column: PgColumn, ids: string[]) => inArray(column, ids);
    if (input.uploadsIn.length) {
      await move(
        tx,
        { owner: media.uploadedById },
        sourceId,
        targetId,
        within(media.eventId, input.uploadsIn),
      );
    }
    if (input.mentionsIn.length) {
      const photos = tx
        .select({ id: media.id })
        .from(media)
        .where(inArray(media.eventId, input.mentionsIn));
      await move(
        tx,
        { owner: mediaMentions.userId, per: mediaMentions.mediaId },
        sourceId,
        targetId,
        inArray(mediaMentions.mediaId, photos),
      );
    }
    if (input.attendanceIn.length) {
      await move(
        tx,
        { owner: eventParticipants.userId, per: eventParticipants.eventId },
        sourceId,
        targetId,
        within(eventParticipants.eventId, input.attendanceIn),
      );
    }
    for (const name of input.move) {
      for (const claim of MOVES[name]) {
        await move(tx, claim, sourceId, targetId);
      }
    }
    // Consent to being recognised is about a person, not about an account.
    await deleteFaceData(tx, sourceId);

    const updatedAt = new Date();
    const label = [target.name, target.slackId, target.hackclubId]
      .filter(Boolean)
      .join(" / ");
    await tx
      .update(users)
      .set({
        // Handles are unique, so the source has to let go of it first.
        ...(input.profile.includes("handle") ? { handle: null } : {}),
        ...(input.scrubSource
          ? {
              name: "Migrated User",
              preferredName: null,
              bio: null,
              socialLinks: null,
            }
          : {}),
        ...(input.login === "keep"
          ? {
              migratedToUserId: null,
              migrationMode: null,
              migrationMessage: null,
            }
          : {
              migratedToUserId: targetId,
              migrationMode: input.login,
              migrationMessage: `You have been migrated to ${label}. Please log in with that account.`,
            }),
        updatedAt,
      })
      .where(eq(users.id, sourceId));
    if (input.profile.length) {
      const taken = Object.fromEntries(
        input.profile.map((field) => [field, source[field]]),
      );
      await tx
        .update(users)
        .set({ ...taken, updatedAt })
        .where(eq(users.id, targetId));
    }
  });
}
