export type Endpoint = {
  method: "GET" | "POST" | "PATCH" | "DELETE";
  path: string;
  /** What to put behind the ? or in the body. */
  takes?: string;
  /** Fills the box when you tap it. */
  example?: string;
  adminOnly?: boolean;
};

const list = "page, limit";

/** What's on the developer page. The details are in docs/API.md. */
export const endpointsFor = (
  album: string | null,
  isAdmin: boolean,
): Endpoint[] =>
  (
    [
      {
        method: "GET",
        path: "/media",
        takes: `type, event, random, ${list}`,
        example: "media?type=photo&limit=6",
      },
      { method: "GET", path: "/media/:id" },
      { method: "POST", path: "/media", takes: "file, eventId, tags" },
      {
        method: "GET",
        path: "/events",
        takes: `search, ${list}`,
        example: "events?limit=6",
      },
      {
        method: "GET",
        path: "/events/:slug",
        example: album ? `events/${album}` : undefined,
      },
      {
        method: "GET",
        path: "/series",
        takes: list,
        example: "series?limit=6",
      },
      { method: "GET", path: "/series/:slug" },
      {
        method: "POST",
        path: "/events",
        takes: "name, slug, seriesId",
        adminOnly: true,
      },
      {
        method: "PATCH",
        path: "/media/:id",
        takes: "caption, metadata, eventId, uploadedById",
        adminOnly: true,
      },
      { method: "DELETE", path: "/media/:id", adminOnly: true },
    ] satisfies Endpoint[] as Endpoint[]
  ).filter((endpoint) => isAdmin || !endpoint.adminOnly);
