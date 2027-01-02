/** Signed access does not turn a private album into public content. */
export function mediaCachePolicy(
  visibility: string,
  blurStatus: string | null,
) {
  return visibility === "public" && blurStatus !== "approved"
    ? "public, max-age=300, stale-while-revalidate=60"
    : "private, no-store";
}
