/** Only photos anyone may see belong in a shared cache. */
export const isPubliclyCacheable = (
  visibility: string,
  blurStatus: string | null,
) => visibility === "public" && blurStatus !== "approved";
