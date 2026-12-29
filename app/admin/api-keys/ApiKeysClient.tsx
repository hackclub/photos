"use client";
import { format } from "date-fns";
import { useState } from "react";
import { revokeApiKeyAdmin } from "@/app/actions/admin-api-keys";
import { RowMenu } from "@/components/admin/RowMenu";
import { AdminSearch, AdminToolbar } from "@/components/ui/AdminPageLayout";
import ConfirmModal from "@/components/ui/ConfirmModal";
import { EmptyState } from "@/components/ui/kit";
import LoadingSpinner from "@/components/ui/LoadingSpinner";
import { notify } from "@/components/ui/notify";
import UserAvatar from "@/components/ui/UserAvatar";
import { logger } from "@/lib/client-logger";

interface ApiKey {
  id: string;
  key: string;
  name: string | null;
  note: string | null;
  createdAt: Date;
  lastUsedAt: Date | null;
  canUpload: boolean;
  isAdmin: boolean;
  isRevoked: boolean;
  rateLimitRequestCount: number | null;
  user: {
    id: string;
    name: string;
    handle: string | null;
    slackId?: string | null;
    avatarUrl?: string | null;
  };
}
export default function ApiKeyList({ initialKeys }: { initialKeys: ApiKey[] }) {
  const [keys, setKeys] = useState(initialKeys);
  const [search, setSearch] = useState("");
  const [revokingId, setRevokingId] = useState<string | null>(null);
  const [isRevoking, setIsRevoking] = useState(false);
  const filteredKeys = keys.filter((key) => {
    const term = search.toLowerCase();
    return (
      (key.name?.toLowerCase() || "").includes(term) ||
      (key.note?.toLowerCase() || "").includes(term) ||
      key.key.toLowerCase().includes(term) ||
      key.user.name.toLowerCase().includes(term) ||
      key.id.toLowerCase().includes(term)
    );
  });
  const handleRevoke = async () => {
    if (!revokingId) return;
    setIsRevoking(true);
    try {
      const result = await revokeApiKeyAdmin(revokingId);
      if (result.success) {
        setKeys(
          keys.map((k) =>
            k.id === revokingId ? { ...k, isRevoked: true } : k,
          ),
        );
        setRevokingId(null);
      } else {
        notify("Couldn't delete that key");
      }
    } catch (error) {
      logger.error("Error revoking key:", error);
      notify("That didn't work. Try again.");
    } finally {
      setIsRevoking(false);
    }
  };
  return (
    <div>
      <AdminToolbar>
        <AdminSearch
          placeholder="Search keys by name, key, user, or ID..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </AdminToolbar>

      {filteredKeys.length === 0 ? (
        <div className="rounded-panel bg-surface">
          <EmptyState
            title="No API keys found"
            description={
              keys.length === 0 ? undefined : "Nothing matches your search."
            }
          />
        </div>
      ) : (
        <div className="rounded-panel bg-surface text-sm">
          <div className="sticky top-11 z-10 flex items-center gap-3 rounded-t-panel border-b border-line bg-canvas px-4 py-2 text-[13px] text-ink-2">
            <span className="flex-1">Key</span>
            <span className="hidden w-40 md:block">User</span>
            <span className="hidden w-32 sm:block">Permissions</span>
            <span className="hidden w-40 lg:block">Usage</span>
            <span className="w-8" />
          </div>
          <div className="divide-y divide-line">
            {filteredKeys.map((key) => (
              <div
                key={key.id}
                className="flex items-center gap-3 px-4 py-2.5 transition-colors hover:bg-surface"
              >
                <div className="min-w-0 flex-1">
                  <p
                    className={`truncate ${key.isRevoked ? "text-ink-3 line-through" : "text-ink"}`}
                  >
                    {key.name || "Unnamed key"}
                    {key.isRevoked ? (
                      <span className="ml-2 text-xs no-underline text-danger">
                        Revoked
                      </span>
                    ) : null}
                  </p>
                  <p className="truncate font-mono text-[13px] text-ink-2">
                    {key.key}
                  </p>
                  {key.note ? (
                    <p className="truncate text-xs text-ink-2">{key.note}</p>
                  ) : null}
                </div>
                <div className="hidden w-40 min-w-0 items-center gap-2 md:flex">
                  <UserAvatar user={key.user} size="sm" />
                  <div className="min-w-0">
                    <p className="truncate text-ink-2">{key.user.name}</p>
                    {key.user.handle ? (
                      <p className="truncate text-[13px] text-ink-2">
                        @{key.user.handle}
                      </p>
                    ) : null}
                  </div>
                </div>
                <p className="hidden w-32 text-xs text-ink-2 sm:block">
                  {key.canUpload ? "Upload" : "Read only"}
                  {key.isAdmin ? " · Global admin" : ""}
                </p>
                <div className="hidden w-40 text-xs lg:block">
                  <p className="text-ink-2">
                    {key.lastUsedAt
                      ? format(new Date(key.lastUsedAt), "MMM d, yyyy HH:mm")
                      : "Never used"}
                  </p>
                  <p className="text-ink-3">
                    Created {format(new Date(key.createdAt), "MMM d, yyyy")} ·{" "}
                    {key.rateLimitRequestCount || 0}/hr
                  </p>
                </div>
                <div className="flex w-8 justify-end">
                  <RowMenu
                    label={`Actions for ${key.name || "key"}`}
                    items={[
                      {
                        label: "Revoke key",
                        danger: true,
                        hidden: key.isRevoked,
                        onSelect: () => setRevokingId(key.id),
                      },
                    ]}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      <ConfirmModal
        isOpen={!!revokingId}
        onClose={() => setRevokingId(null)}
        onConfirm={handleRevoke}
        title="Revoke API key"
        message="Are you sure you want to revoke this API key? This action cannot be undone and any applications using this key will stop working immediately."
        confirmText={
          isRevoking ? (
            <LoadingSpinner size="sm" label="Revoking…" />
          ) : (
            "Revoke key"
          )
        }
        danger={true}
        disabled={isRevoking}
      />
    </div>
  );
}
