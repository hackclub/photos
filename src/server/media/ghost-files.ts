const DERIVED_KEY = /^derived\/([0-9a-f-]{36})\//i;

/**
 * A storage key is an orphan only when nothing owns it. Generated images are
 * owned by their media row, not by a database column, so they follow that row.
 */
export function isGhostKey(
  key: string,
  foundKeys: ReadonlySet<string>,
  liveMediaIds: ReadonlySet<string>,
) {
  if (foundKeys.has(key)) return false;
  const derivedId = DERIVED_KEY.exec(key)?.[1];
  if (derivedId) return !liveMediaIds.has(derivedId);
  return true;
}
