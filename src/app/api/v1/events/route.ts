import { z } from "zod";
import { albumInput } from "@/features/albums/input";
import { getApiEvent, listApiEvents } from "@/features/api/albums";
import { parseBody, parseList } from "@/features/api/list";
import { auditLog } from "@/server/audit";
import { db } from "@/server/db";
import { events } from "@/server/db/schema";
import { AppError, isDuplicate } from "@/server/errors";
import { apiAdminRoute, apiRoute } from "@/server/http";

export const GET = apiRoute("Listing events", async ({ request, auth }) => {
  const query = parseList(request, 50, {
    search: z.string().max(200).optional(),
  });
  return {
    data: await listApiEvents(auth, query),
    pagination: query.pagination,
  };
});

const body = albumInput.extend({
  slug: z
    .string()
    .regex(/^[a-z0-9][a-z0-9-]{1,80}$/, "Use lowercase letters and dashes"),
});

export const POST = apiAdminRoute(
  "Creating an event",
  async ({ request, auth }) => {
    const input = await parseBody(request, body);
    const [event] = await db
      .insert(events)
      .values({ ...input, createdById: auth.viewer.id })
      .returning({ id: events.id, slug: events.slug })
      .catch((error) => {
        if (!isDuplicate(error)) throw error;
        throw new AppError("An event with this slug already exists", 409);
      });
    await auditLog(auth.viewer.id, "create", "event", event.id, {
      apiKeyId: auth.keyId,
      name: input.name,
    });
    const data = await getApiEvent(auth, event.slug);
    return Response.json({ data }, { status: 201 });
  },
);
