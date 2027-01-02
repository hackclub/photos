type Names = { handle?: string | null; preferredName?: string | null };

/** All it takes to show someone. Select these columns from `users`. */
export const publicUserColumns = {
  id: true,
  handle: true,
  preferredName: true,
  slackId: true,
} as const;

export const getSlackAvatarUrl = (slackId?: string | null) =>
  slackId
    ? `https://cachet.dunkirk.sh/users/${encodeURIComponent(slackId)}/r`
    : null;

export const getUserDisplayName = (user?: Names | null) =>
  user?.preferredName?.trim() || user?.handle?.trim() || "New user";

export type PublicUser = {
  id: string;
  name: string;
  handle: string | null;
  slackId: string | null;
  avatarUrl: string | null;
};

export const toPublicUser = (
  user: Names & { id: string; slackId?: string | null },
): PublicUser => ({
  id: user.id,
  name: getUserDisplayName(user),
  handle: user.handle ?? null,
  slackId: user.slackId ?? null,
  avatarUrl: getSlackAvatarUrl(user.slackId),
});

export const getInitials = (name: string) =>
  name
    .split(" ")
    .map((word) => word[0] ?? "")
    .join("")
    .slice(0, 2)
    .toUpperCase() || "?";
