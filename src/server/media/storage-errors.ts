/** A missing object is the only storage failure that regeneration can fix. */
export function isMissingObject(error: unknown) {
  if (!error || typeof error !== "object") return false;
  const status = (error as { $metadata?: { httpStatusCode?: number } })
    .$metadata?.httpStatusCode;
  if (status !== undefined) return status === 404;
  return ["NoSuchKey", "NotFound"].includes(
    (error as { name?: string }).name ?? "",
  );
}
