"use client";
import Link from "next/link";
import { useState } from "react";
import {
  adminDeleteUser,
  impersonateUser,
  toggleGlobalAdmin,
} from "@/app/actions/admins";
import { banUser, clearUserMigration, unbanUser } from "@/app/actions/users";
import EditUserModal from "@/components/admin/EditUserModal";
import { RowMenu } from "@/components/admin/RowMenu";
import { AdminSearch, AdminToolbar } from "@/components/ui/AdminPageLayout";
import ConfirmModal from "@/components/ui/ConfirmModal";
import { Button, EmptyState, Segmented } from "@/components/ui/kit";
import LoadingSpinner from "@/components/ui/LoadingSpinner";
import UserAvatar from "@/components/ui/UserAvatar";
import { logger } from "@/lib/client-logger";
import { formatBytes } from "@/lib/format";
import MergeUserModal from "./MergeUserModal";

interface User {
  id: string;
  name: string;
  email: string;
  handle?: string | null;
  slackId: string | null;
  hackclubId?: string;
  isGlobalAdmin: boolean;
  isBanned: boolean;
  bannedAt: Date | null;
  bannedById: string | null;
  banReason: string | null;
  verificationStatus: string | null;
  createdAt: Date;
  bio?: string | null;
  preferredName?: string | null;
  socialLinks?: Record<string, string> | null;
  storageLimit: number;
  migratedToUserId?: string | null;
  migrationMode?: "notify" | "alias" | null;
  migrationMessage?: string | null;
}
interface UserWithStats {
  user: User;
  photoCount: number;
  storageUsed: number;
  bannedByName?: string;
  migratedToName?: string;
}
interface UsersClientProps {
  usersWithStats: UserWithStats[];
  totalUsers: number;
  adminCount: number;
  verifiedCount: number;
  bannedCount: number;
}
export default function UsersClient({
  usersWithStats: initialUsers,
  totalUsers,
  adminCount,
  verifiedCount,
  bannedCount,
}: UsersClientProps) {
  const [users, setUsers] = useState(initialUsers);
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<
    "all" | "admin" | "verified" | "banned"
  >("all");
  const [banModalOpen, setBanModalOpen] = useState(false);
  const [unbanModalOpen, setUnbanModalOpen] = useState(false);
  const [editModalOpen, setEditModalOpen] = useState(false);
  const [deleteModalOpen, setDeleteModalOpen] = useState(false);
  const [adminToggleModalOpen, setAdminToggleModalOpen] = useState(false);
  const [impersonateModalOpen, setImpersonateModalOpen] = useState(false);
  const [mergeModalOpen, setMergeModalOpen] = useState(false);
  const [clearMigrationModalOpen, setClearMigrationModalOpen] = useState(false);
  const [selectedUser, setSelectedUser] = useState<UserWithStats | null>(null);
  const [banReason, setBanReason] = useState("");
  const [banDeleteContent, setBanDeleteContent] = useState(true);
  const [processing, setProcessing] = useState(false);
  const [visibleCount, setVisibleCount] = useState(20);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const filteredUsers = users.filter(({ user }) => {
    const query = searchQuery.toLowerCase();
    const matchesSearch =
      user.name.toLowerCase().includes(query) ||
      user.email.toLowerCase().includes(query) ||
      user.slackId?.toLowerCase().includes(query) ||
      user.migrationMode?.toLowerCase().includes(query) ||
      user.migrationMessage?.toLowerCase().includes(query);
    let matchesStatus = true;
    if (statusFilter === "admin") matchesStatus = user.isGlobalAdmin;
    if (statusFilter === "verified")
      matchesStatus = user.verificationStatus === "verified";
    if (statusFilter === "banned") matchesStatus = user.isBanned;
    return matchesSearch && matchesStatus;
  });
  const visibleUsers = filteredUsers.slice(0, visibleCount);
  const handleLoadMore = () => {
    setIsLoadingMore(true);
    setTimeout(() => {
      setVisibleCount((prev) => prev + 20);
      setIsLoadingMore(false);
    }, 500);
  };
  const handleBanClick = (userWithStats: UserWithStats) => {
    setSelectedUser(userWithStats);
    setBanReason("");
    setBanDeleteContent(true);
    setBanModalOpen(true);
  };
  const handleUnbanClick = (userWithStats: UserWithStats) => {
    setSelectedUser(userWithStats);
    setUnbanModalOpen(true);
  };
  const handleEditClick = (userWithStats: UserWithStats) => {
    setSelectedUser(userWithStats);
    setEditModalOpen(true);
  };
  const handleDeleteClick = (userWithStats: UserWithStats) => {
    setSelectedUser(userWithStats);
    setDeleteModalOpen(true);
  };
  const handleAdminToggleClick = (userWithStats: UserWithStats) => {
    setSelectedUser(userWithStats);
    setAdminToggleModalOpen(true);
  };
  const handleImpersonateClick = (userWithStats: UserWithStats) => {
    setSelectedUser(userWithStats);
    setImpersonateModalOpen(true);
  };
  const handleMergeClick = (userWithStats: UserWithStats) => {
    setSelectedUser(userWithStats);
    setMergeModalOpen(true);
  };
  const handleClearMigrationClick = (userWithStats: UserWithStats) => {
    setSelectedUser(userWithStats);
    setClearMigrationModalOpen(true);
  };
  const handleImpersonate = async () => {
    if (!selectedUser) return;
    setProcessing(true);
    try {
      const result = await impersonateUser(selectedUser.user.id);
      if (!result.success) throw new Error(result.error);
      window.location.href = "/";
    } catch (error) {
      logger.error("Error impersonating user:", error);
      alert("Failed to impersonate user");
      setProcessing(false);
    }
  };
  const handleAdminToggle = async () => {
    if (!selectedUser) return;
    setProcessing(true);
    try {
      const result = await toggleGlobalAdmin(selectedUser.user.id);
      if (result.success) {
        setUsers(
          users.map((u) =>
            u.user.id === selectedUser.user.id
              ? {
                  ...u,
                  user: {
                    ...u.user,
                    isGlobalAdmin: result.isGlobalAdmin ?? false,
                  },
                }
              : u,
          ),
        );
        setAdminToggleModalOpen(false);
        setSelectedUser(null);
      } else {
        throw new Error(result.error);
      }
    } catch (error) {
      logger.error("Error toggling admin status:", error);
      alert("Failed to update admin status");
    } finally {
      setProcessing(false);
    }
  };
  const handleBan = async () => {
    if (!selectedUser) return;
    setProcessing(true);
    try {
      const result = await banUser(
        selectedUser.user.id,
        banReason,
        banDeleteContent,
      );
      if (!result.success) throw new Error(result.error);
      setUsers(
        users.map((u) =>
          u.user.id === selectedUser.user.id
            ? {
                ...u,
                user: {
                  ...u.user,
                  isBanned: true,
                  bannedAt: new Date(),
                  banReason,
                },
                photoCount: banDeleteContent ? 0 : u.photoCount,
                storageUsed: banDeleteContent ? 0 : u.storageUsed,
              }
            : u,
        ),
      );
      setBanModalOpen(false);
      setSelectedUser(null);
      setBanReason("");
    } catch (error) {
      logger.error("Error banning user:", error);
      alert("Failed to ban user");
    } finally {
      setProcessing(false);
    }
  };
  const handleDelete = async () => {
    if (!selectedUser) return;
    setProcessing(true);
    try {
      const result = await adminDeleteUser(selectedUser.user.id);
      if (!result.success) throw new Error(result.error);
      setUsers(users.filter((u) => u.user.id !== selectedUser.user.id));
      setDeleteModalOpen(false);
      setSelectedUser(null);
    } catch (error) {
      logger.error("Error deleting user:", error);
      alert("Failed to delete user");
    } finally {
      setProcessing(false);
    }
  };
  const handleUnban = async () => {
    if (!selectedUser) return;
    setProcessing(true);
    try {
      const result = await unbanUser(selectedUser.user.id);
      if (!result.success) throw new Error(result.error);
      setUsers(
        users.map((u) =>
          u.user.id === selectedUser.user.id
            ? {
                ...u,
                user: {
                  ...u.user,
                  isBanned: false,
                  bannedAt: null,
                  bannedById: null,
                  banReason: null,
                },
              }
            : u,
        ),
      );
      setUnbanModalOpen(false);
      setSelectedUser(null);
    } catch (error) {
      logger.error("Error unbanning user:", error);
      alert("Failed to unban user");
    } finally {
      setProcessing(false);
    }
  };
  const handleClearMigration = async () => {
    if (!selectedUser) return;
    setProcessing(true);
    try {
      const result = await clearUserMigration(selectedUser.user.id);
      if (!result.success) throw new Error(result.error);
      setUsers(
        users.map((u) =>
          u.user.id === selectedUser.user.id
            ? {
                ...u,
                user: {
                  ...u.user,
                  migratedToUserId: null,
                  migrationMode: null,
                  migrationMessage: null,
                },
                migratedToName: undefined,
              }
            : u,
        ),
      );
      setClearMigrationModalOpen(false);
      setSelectedUser(null);
    } catch (error) {
      logger.error("Error clearing migration:", error);
      alert("Failed to clear migration");
    } finally {
      setProcessing(false);
    }
  };
  return (
    <>
      <AdminToolbar>
        <AdminSearch
          placeholder="Search by name, email, or Slack ID..."
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
        />
        <Segmented
          value={statusFilter}
          onChange={setStatusFilter}
          options={[
            { value: "all", label: `All ${totalUsers}` },
            { value: "admin", label: `Admins ${adminCount}` },
            { value: "verified", label: `Verified ${verifiedCount}` },
            { value: "banned", label: `Banned ${bannedCount}` },
          ]}
          className="self-start"
        />
      </AdminToolbar>

      {visibleUsers.length === 0 ? (
        <div className="rounded-panel border border-line">
          <EmptyState
            title={searchQuery ? "No matching users" : "No users found"}
            description={
              searchQuery ? "Try a different search or filter." : undefined
            }
          />
        </div>
      ) : (
        <div className="rounded-panel border border-line text-sm">
          <div className="sticky top-11 z-10 flex items-center gap-3 rounded-t-panel border-b border-line bg-canvas px-4 py-2 text-xs text-ink-3">
            <span className="flex-1">User</span>
            <span className="hidden w-36 md:block">Status</span>
            <span className="hidden w-16 text-right sm:block">Photos</span>
            <span className="hidden w-24 text-right lg:block">Storage</span>
            <span className="hidden w-24 text-right lg:block">Joined</span>
            <span className="w-8" />
          </div>
          <div className="divide-y divide-line">
            {visibleUsers.map((entry) => {
              const {
                user,
                photoCount,
                storageUsed,
                bannedByName,
                migratedToName,
              } = entry;
              const status = user.isBanned
                ? null
                : [
                    user.isGlobalAdmin ? "Admin" : null,
                    user.migrationMode
                      ? `Migrated (${user.migrationMode})`
                      : null,
                    user.verificationStatus === "verified"
                      ? "Verified"
                      : user.verificationStatus === "needs_submission"
                        ? "Pending"
                        : null,
                  ]
                    .filter(Boolean)
                    .join(" · ");
              return (
                <div
                  key={user.id}
                  className="flex items-center gap-3 px-4 py-2.5 transition-colors hover:bg-surface"
                >
                  <Link
                    prefetch={false}
                    href={`/users/${user.handle || user.id}`}
                    className="flex min-w-0 flex-1 items-center gap-3"
                  >
                    <UserAvatar user={user} size="sm" />
                    <div className="min-w-0">
                      <p
                        className={`truncate font-medium ${user.isBanned ? "text-ink-3" : "text-ink"}`}
                      >
                        {user.name}
                        {user.handle ? (
                          <span className="ml-1.5 font-normal text-ink-3">
                            @{user.handle}
                          </span>
                        ) : null}
                      </p>
                      <p className="truncate text-xs text-ink-3">
                        {user.email}
                      </p>
                    </div>
                  </Link>
                  <div className="hidden w-36 min-w-0 text-xs md:block">
                    {user.isBanned ? (
                      <p
                        className="truncate text-red-400"
                        title={user.banReason || undefined}
                      >
                        Banned
                        {bannedByName ? ` by ${bannedByName}` : ""}
                      </p>
                    ) : (
                      <p className="truncate text-ink-2">{status || "—"}</p>
                    )}
                    {user.migrationMode && migratedToName ? (
                      <p className="truncate text-ink-3" title={migratedToName}>
                        To {migratedToName}
                      </p>
                    ) : null}
                  </div>
                  <span className="hidden w-16 text-right tabular-nums text-ink-2 sm:block">
                    {photoCount.toLocaleString()}
                  </span>
                  <span className="hidden w-24 text-right tabular-nums text-ink-2 lg:block">
                    {formatBytes(storageUsed)}
                  </span>
                  <span className="hidden w-24 text-right tabular-nums text-ink-3 lg:block">
                    {new Date(user.createdAt).toLocaleDateString("en-US", {
                      year: "numeric",
                      month: "short",
                      day: "numeric",
                    })}
                  </span>
                  <div className="flex w-8 justify-end">
                    <RowMenu
                      label={`Actions for ${user.name}`}
                      items={[
                        {
                          label: "Edit",
                          onSelect: () => handleEditClick(entry),
                        },
                        {
                          label: "Merge into another user",
                          onSelect: () => handleMergeClick(entry),
                        },
                        {
                          label: "Impersonate",
                          onSelect: () => handleImpersonateClick(entry),
                        },
                        {
                          label: "Disable migration",
                          hidden: !user.migrationMode,
                          onSelect: () => handleClearMigrationClick(entry),
                        },
                        {
                          label: user.isGlobalAdmin
                            ? "Remove admin"
                            : "Make admin",
                          onSelect: () => handleAdminToggleClick(entry),
                        },
                        user.isBanned
                          ? {
                              label: "Unban",
                              onSelect: () => handleUnbanClick(entry),
                            }
                          : {
                              label: "Ban",
                              danger: true,
                              disabled: user.isGlobalAdmin,
                              onSelect: () => handleBanClick(entry),
                            },
                        {
                          label: "Delete",
                          danger: true,
                          disabled: user.isGlobalAdmin,
                          onSelect: () => handleDeleteClick(entry),
                        },
                      ]}
                    />
                  </div>
                </div>
              );
            })}
          </div>
          {visibleUsers.length < filteredUsers.length ? (
            <div className="flex items-center justify-between border-t border-line px-4 py-3">
              <p className="text-xs text-ink-3">
                Showing {visibleUsers.length} of {filteredUsers.length}
              </p>
              <Button
                size="sm"
                onClick={handleLoadMore}
                disabled={isLoadingMore}
              >
                {isLoadingMore ? (
                  <LoadingSpinner size="sm" label="Loading…" />
                ) : (
                  "Show more"
                )}
              </Button>
            </div>
          ) : null}
        </div>
      )}

      <ConfirmModal
        isOpen={banModalOpen}
        onClose={() => !processing && setBanModalOpen(false)}
        onConfirm={handleBan}
        title="Ban user"
        message={
          <div className="space-y-4">
            <p className="text-ink-2">
              Are you sure you want to ban{" "}
              <strong className="text-ink">{selectedUser?.user.name}</strong>?
            </p>

            <div className="flex items-center justify-between p-3 bg-raised/50 rounded-ctl border border-line">
              <label
                htmlFor="banDeleteContent"
                className="text-sm text-ink-2 cursor-pointer select-none flex-1"
              >
                <span className="block font-medium text-ink mb-0.5">
                  Delete all content
                </span>
                Permanently remove all photos and videos uploaded by this user.
              </label>
              <button
                type="button"
                role="switch"
                aria-checked={banDeleteContent}
                onClick={() => setBanDeleteContent(!banDeleteContent)}
                className={`relative h-5 w-9 shrink-0 rounded-full border transition-colors ${banDeleteContent ? "border-ink bg-ink" : "border-line-strong bg-raised"}`}
              >
                <span
                  aria-hidden="true"
                  className={`absolute top-1/2 size-3.5 -translate-y-1/2 rounded-full transition-all ${banDeleteContent ? "left-[18px] bg-canvas" : "left-0.5 bg-ink-3"}`}
                />
              </button>
            </div>

            <div>
              <label
                htmlFor="banReason"
                className="block text-sm font-medium text-ink-2 mb-2"
              >
                Reason for ban (optional)
              </label>
              <textarea
                id="banReason"
                value={banReason}
                onChange={(e) => setBanReason(e.target.value)}
                placeholder="Enter reason for banning this user..."
                className="w-full px-3 py-2 bg-canvas border border-line rounded-ctl text-sm text-ink placeholder:text-ink-3 focus:border-line-strong resize-none"
                rows={3}
                disabled={processing}
              />
            </div>
          </div>
        }
        confirmText={
          processing ? (
            <LoadingSpinner size="sm" label="Banning…" />
          ) : (
            "Ban user"
          )
        }
        confirmButtonClass="bg-red-600 text-white hover:bg-red-700"
        disabled={processing}
      />

      <ConfirmModal
        isOpen={unbanModalOpen}
        onClose={() => !processing && setUnbanModalOpen(false)}
        onConfirm={handleUnban}
        title="Unban user"
        message={
          <div className="space-y-4">
            <p className="text-ink-2">
              Are you sure you want to unban{" "}
              <strong className="text-ink">{selectedUser?.user.name}</strong>?
            </p>
            <p className="text-sm text-ink-2">
              They will be able to sign in and use the platform again.
            </p>
          </div>
        }
        confirmText={
          processing ? (
            <LoadingSpinner size="sm" label="Unbanning…" />
          ) : (
            "Unban user"
          )
        }
        confirmButtonClass="border border-line bg-raised text-ink hover:bg-hover"
        disabled={processing}
      />

      <ConfirmModal
        isOpen={deleteModalOpen}
        onClose={() => !processing && setDeleteModalOpen(false)}
        onConfirm={handleDelete}
        title="Delete user"
        message={
          <div className="space-y-4">
            <p className="text-ink-2">
              Are you sure you want to delete{" "}
              <strong className="text-ink">{selectedUser?.user.name}</strong>?
            </p>
            <div className="bg-surface border border-line rounded-ctl p-3">
              <p className="text-sm text-ink-2">
                <strong>Warning:</strong> This action is irreversible. All data
                associated with this user, including photos, albums, and
                folders, will be permanently deleted.
              </p>
            </div>
          </div>
        }
        confirmText={
          processing ? (
            <LoadingSpinner size="sm" label="Deleting…" />
          ) : (
            "Delete user"
          )
        }
        confirmButtonClass="bg-red-600 text-white hover:bg-red-700"
        disabled={processing}
      />

      <ConfirmModal
        isOpen={impersonateModalOpen}
        onClose={() => !processing && setImpersonateModalOpen(false)}
        onConfirm={handleImpersonate}
        title="Impersonate user"
        message={
          <div className="space-y-4">
            <p className="text-ink-2">
              Are you sure you want to impersonate{" "}
              <strong className="text-ink">{selectedUser?.user.name}</strong>?
            </p>
            <div className="bg-surface border border-line rounded-ctl p-3">
              <p className="text-sm text-ink-2">
                <strong>Note:</strong> You will be logged in as this user. To
                return to your admin account, you will need to log out and log
                back in.
              </p>
            </div>
          </div>
        }
        confirmText={
          processing ? (
            <LoadingSpinner size="sm" label="Switching…" />
          ) : (
            "Impersonate"
          )
        }
        confirmButtonClass="border border-line bg-raised text-ink hover:bg-hover"
        disabled={processing}
      />

      <ConfirmModal
        isOpen={adminToggleModalOpen}
        onClose={() => !processing && setAdminToggleModalOpen(false)}
        onConfirm={handleAdminToggle}
        title={
          selectedUser?.user.isGlobalAdmin
            ? "Remove Admin Access"
            : "Grant Admin Access"
        }
        message={
          <div className="space-y-4">
            <p className="text-ink-2">
              Are you sure you want to{" "}
              {selectedUser?.user.isGlobalAdmin
                ? "remove admin access from"
                : "grant admin access to"}{" "}
              <strong className="text-ink">{selectedUser?.user.name}</strong>?
            </p>
            {!selectedUser?.user.isGlobalAdmin && (
              <div className="bg-surface border border-line rounded-ctl p-3">
                <p className="text-sm text-ink-2">
                  <strong>Warning:</strong> Global admins have full access to
                  manage users, content, and system settings.
                </p>
              </div>
            )}
          </div>
        }
        confirmText={
          processing ? (
            <LoadingSpinner size="sm" label="Updating…" />
          ) : selectedUser?.user.isGlobalAdmin ? (
            "Remove Admin"
          ) : (
            "Make Admin"
          )
        }
        confirmButtonClass={
          selectedUser?.user.isGlobalAdmin
            ? "bg-red-600 text-white hover:bg-red-700"
            : "border border-line bg-raised text-ink hover:bg-hover"
        }
        disabled={processing}
      />

      <ConfirmModal
        isOpen={clearMigrationModalOpen}
        onClose={() => !processing && setClearMigrationModalOpen(false)}
        onConfirm={handleClearMigration}
        title="Disable Migration"
        message={
          <div className="space-y-4">
            <p className="text-ink-2">
              Disable migration for{" "}
              <strong className="text-ink">{selectedUser?.user.name}</strong>?
            </p>
            <div className="bg-surface border border-line rounded-ctl p-3">
              <p className="text-sm text-ink-2">
                This only clears alias/redirect/login migration fields. It does
                not undo any moved photos, tags, attendance, profile fields, or
                other data.
              </p>
            </div>
          </div>
        }
        confirmText={
          processing ? (
            <LoadingSpinner size="sm" label="Disabling…" />
          ) : (
            "Disable Migration"
          )
        }
        confirmButtonClass="bg-red-600 text-white hover:bg-red-700"
        disabled={processing}
      />

      {editModalOpen && selectedUser && (
        <EditUserModal
          user={selectedUser.user}
          onClose={() => setEditModalOpen(false)}
          onSave={(updatedUser) => {
            setUsers(
              users.map((u) =>
                u.user.id === updatedUser.id
                  ? {
                      ...u,
                      user: {
                        ...u.user,
                        ...updatedUser,
                      },
                    }
                  : u,
              ),
            );
          }}
        />
      )}

      {mergeModalOpen && selectedUser && (
        <MergeUserModal
          initialUser={selectedUser.user}
          onClose={() => {
            if (!processing) {
              setMergeModalOpen(false);
              setSelectedUser(null);
            }
          }}
          onMerged={() => window.location.reload()}
        />
      )}
    </>
  );
}
