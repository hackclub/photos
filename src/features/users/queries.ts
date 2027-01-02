import "server-only";
import { desc, eq } from "drizzle-orm";
import { db } from "@/server/db";
import { blurRequests, reports } from "@/server/db/schema";
import { defineUserQuery, nothing } from "@/server/query";

const photo = { columns: { id: true, filename: true } } as const;

export const userQueries = {
  myReports: defineUserQuery(nothing, async (viewer) =>
    db.query.reports.findMany({
      where: eq(reports.reporterId, viewer.id),
      orderBy: [desc(reports.createdAt)],
      limit: 200,
      columns: {
        id: true,
        reason: true,
        status: true,
        resolutionNotes: true,
        createdAt: true,
      },
      with: { media: photo },
    }),
  ),
  myBlurRequests: defineUserQuery(nothing, async (viewer) =>
    db.query.blurRequests.findMany({
      where: eq(blurRequests.requesterId, viewer.id),
      orderBy: [desc(blurRequests.createdAt)],
      limit: 200,
      columns: { id: true, status: true, source: true, createdAt: true },
      with: { media: photo },
    }),
  ),
};
