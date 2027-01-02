import { and, eq, inArray, notInArray, sql } from "drizzle-orm";
import { db } from "@/server/db";
import {
  eventFaceIndexes,
  eventParticipants,
  faceBlurSubscriptions,
  faceMatchSuggestions,
  facePrivacyPreferences,
  faceScans,
  faceSystemSettings,
  media,
} from "@/server/db/schema";
import { ensure } from "@/server/errors";
import { logger } from "@/server/logger";
import { blurNewMatches } from "./automatic-blur";
import { decryptFaceTemplate } from "./crypto";
import { vision } from "./vision-client";

const MAX_AGE_MS = 2 * 365.25 * 24 * 60 * 60 * 1000;
const BLUR_SCAN_GOOD_FOR_MS = 30 * 24 * 60 * 60 * 1000;

export type FaceMatch = {
  detectionId: string;
  mediaId: string;
  similarity: number;
};
type FaceScan = typeof faceScans.$inferSelect;

/** A finished scan of this person: a certain one, or the one they use now. */
export async function findFaceScan(userId: string, scanId?: string) {
  return db.query.faceScans.findFirst({
    where: and(
      eq(faceScans.userId, userId),
      eq(faceScans.status, "ready"),
      scanId ? eq(faceScans.id, scanId) : eq(faceScans.isActive, true),
    ),
  });
}

/** Blurring is public, so it takes better proof of who's asking. */
export function ensureBlurQuality(scan: FaceScan) {
  ensure(
    scan.highQuality &&
      Date.now() - scan.createdAt.getTime() < BLUR_SCAN_GOOD_FOR_MS,
    "A high-quality face scan from the last 30 days is required",
    422,
  );
}

/** Every photo in an album that looks like the person in the scan. */
export async function searchAlbum(
  scan: Pick<FaceScan, "templateEncrypted">,
  eventId: string,
  threshold: "suggestion" | "blur",
): Promise<FaceMatch[]> {
  const index = await db.query.eventFaceIndexes.findFirst({
    where: and(
      eq(eventFaceIndexes.eventId, eventId),
      eq(eventFaceIndexes.enabled, true),
    ),
  });
  if (!scan.templateEncrypted || !index?.galleryId) return [];
  const { candidates } = await vision.search(
    index.galleryId,
    decryptFaceTemplate(scan.templateEncrypted),
    threshold === "blur" ? index.blurThreshold : index.suggestionThreshold,
  );
  return candidates.flatMap(({ similarity, metadata }) =>
    metadata?.detectionId && metadata.mediaId
      ? {
          detectionId: metadata.detectionId,
          mediaId: metadata.mediaId,
          similarity,
        }
      : [],
  );
}

export async function saveSuggestions(
  userId: string,
  faceScanId: string,
  matches: FaceMatch[],
) {
  const rows = [
    ...new Map(matches.map((match) => [match.detectionId, match])).values(),
  ].map((match) => ({ userId, faceScanId, ...match }));
  for (let i = 0; i < rows.length; i += 500) {
    await db
      .insert(faceMatchSuggestions)
      .values(rows.slice(i, i + 500))
      .onConflictDoUpdate({
        target: [faceMatchSuggestions.userId, faceMatchSuggestions.detectionId],
        set: {
          faceScanId,
          similarity: sql`excluded.similarity`,
          updatedAt: new Date(),
        },
      });
  }
}

/** People change, so a scan from now says little about old photos. */
async function withoutOldPhotos(matches: FaceMatch[], scannedAt: Date) {
  if (matches.length === 0) return matches;
  const rows = await db.query.media.findMany({
    where: inArray(
      media.id,
      matches.map((match) => match.mediaId),
    ),
    columns: { id: true, takenAt: true, uploadedAt: true },
  });
  const recent = new Set(
    rows
      .filter(({ takenAt, uploadedAt }) => {
        const age = scannedAt.getTime() - (takenAt ?? uploadedAt).getTime();
        return Math.abs(age) <= MAX_AGE_MS;
      })
      .map((row) => row.id),
  );
  return matches.filter((match) => recent.has(match.mediaId));
}

async function replaceSuggestions(
  scan: FaceScan,
  eventId: string,
  matches: FaceMatch[],
) {
  const current = matches.map((match) => match.detectionId);
  await db
    .delete(faceMatchSuggestions)
    .where(
      and(
        eq(faceMatchSuggestions.userId, scan.userId),
        eq(faceMatchSuggestions.status, "pending"),
        inArray(
          faceMatchSuggestions.mediaId,
          db
            .select({ id: media.id })
            .from(media)
            .where(eq(media.eventId, eventId)),
        ),
        current.length
          ? notInArray(faceMatchSuggestions.detectionId, current)
          : undefined,
      ),
    );
  await saveSuggestions(scan.userId, scan.id, matches);
}

/** Looks for everyone who joined an album and allows it, or for one of them. */
export async function refreshEventSuggestions(
  eventId: string,
  userId?: string,
) {
  const [settings, people] = await Promise.all([
    db.query.faceSystemSettings.findFirst({
      where: eq(faceSystemSettings.id, "global"),
    }),
    db
      .select({
        scan: faceScans,
        wantsSuggestions: facePrivacyPreferences.autoSuggestionsEnabled,
        blurSince: faceBlurSubscriptions.createdAt,
      })
      .from(eventParticipants)
      .innerJoin(
        faceScans,
        and(
          eq(faceScans.userId, eventParticipants.userId),
          eq(faceScans.isActive, true),
          eq(faceScans.status, "ready"),
        ),
      )
      .innerJoin(
        facePrivacyPreferences,
        and(
          eq(facePrivacyPreferences.userId, eventParticipants.userId),
          eq(facePrivacyPreferences.matchingEnabled, true),
        ),
      )
      .leftJoin(
        faceBlurSubscriptions,
        and(
          eq(faceBlurSubscriptions.userId, eventParticipants.userId),
          eq(faceBlurSubscriptions.eventId, eventId),
          eq(faceBlurSubscriptions.active, true),
        ),
      )
      .where(
        and(
          eq(eventParticipants.eventId, eventId),
          userId ? eq(eventParticipants.userId, userId) : undefined,
        ),
      ),
  ]);
  for (const { scan, wantsSuggestions, blurSince } of people) {
    try {
      if (settings?.autoSuggestions && wantsSuggestions) {
        const matches = await searchAlbum(scan, eventId, "suggestion");
        await replaceSuggestions(
          scan,
          eventId,
          await withoutOldPhotos(matches, scan.createdAt),
        );
      }
      if (blurSince) {
        const matches = await searchAlbum(scan, eventId, "blur");
        await blurNewMatches(scan, matches, blurSince);
      }
    } catch (error) {
      logger.error(`Refreshing face matches for ${scan.userId} failed`, error);
    }
  }
}
