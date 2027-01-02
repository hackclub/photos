import { Avatar } from "@/components/ui/avatar";
import type { PublicUser } from "@/lib/user-display";

/** Someone in a table. */
export const Person = ({ user }: { user: PublicUser }) => (
  <span className="flex min-w-36 max-w-44 items-center gap-2">
    <Avatar user={user} size="sm" />
    <span className="min-w-0">
      <span className="block truncate text-ink">{user.name}</span>
      {user.handle ? (
        <span className="block truncate text-[13px]">@{user.handle}</span>
      ) : null}
    </span>
  </span>
);
