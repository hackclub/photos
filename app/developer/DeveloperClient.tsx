"use client";

import { format } from "date-fns";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { createApiKey, revokeApiKey } from "@/app/actions/api-keys";
import FormInput from "@/components/ui/FormInput";
import { Button } from "@/components/ui/kit";
import LoadingSpinner from "@/components/ui/LoadingSpinner";

interface ApiKey {
  id: string;
  name: string | null;
  note: string | null;
  canUpload: boolean;
  isAdmin: boolean;
  createdAt: Date;
  lastUsedAt: Date | null;
}

export default function DeveloperDashboard({
  initialKeys,
  isGlobalAdmin,
  loadError,
}: {
  initialKeys: ApiKey[];
  isGlobalAdmin: boolean;
  loadError?: string;
}) {
  const router = useRouter();
  const [name, setName] = useState("");
  const [note, setNote] = useState("");
  const [canUpload, setCanUpload] = useState(false);
  const [isAdmin, setIsAdmin] = useState(false);
  const [createdKey, setCreatedKey] = useState<string | null>(null);
  const [pending, setPending] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);

  async function create(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim() || pending) return;
    if (
      (canUpload || isAdmin) &&
      !window.confirm(
        isAdmin
          ? "This key can access private content, upload, edit and delete media as a global admin. Keep it secret. Create key?"
          : "This key can upload to albums you can upload to. You are responsible for its uploads. Keep it secret. Create key?",
      )
    )
      return;
    setPending("create");
    setError("");
    try {
      const result = await createApiKey(
        name.trim(),
        canUpload || isAdmin,
        note.trim(),
        isAdmin,
      );
      if (!result.success || !result.key) {
        setError(result.error || "Could not create the key. Try again.");
        return;
      }
      setCreatedKey(result.key);
      setCopied(false);
      setName("");
      setNote("");
      setCanUpload(false);
      setIsAdmin(false);
      router.refresh();
    } catch {
      setError(
        "Could not create the key. Check your connection and try again.",
      );
    } finally {
      setPending(null);
    }
  }

  async function revoke(key: ApiKey) {
    if (
      pending ||
      !window.confirm(
        `Revoke “${key.name || "Untitled key"}”? Apps using it will stop working. This cannot be undone.`,
      )
    )
      return;
    setPending(key.id);
    setError("");
    try {
      const result = await revokeApiKey(key.id);
      if (!result.success)
        setError(result.error || "Could not revoke the key. Try again.");
      else router.refresh();
    } catch {
      setError(
        "Could not revoke the key. Check your connection and try again.",
      );
    } finally {
      setPending(null);
    }
  }

  async function copy() {
    if (!createdKey) return;
    try {
      await navigator.clipboard.writeText(createdKey);
      setCopied(true);
    } catch {
      setError("Clipboard unavailable. Select the key and copy it manually.");
    }
  }

  return (
    <section aria-labelledby="api-keys-title" className="space-y-4">
      <div>
        <h2 id="api-keys-title" className="text-base font-semibold text-ink">
          API keys
        </h2>
        <p className="mt-1 text-sm text-ink-2">
          Keep keys server-side. Never put them in a public repo or browser app.
        </p>
      </div>
      {(error || loadError) && (
        <p role="alert" className="text-sm text-red-400">
          {error || loadError}
        </p>
      )}
      {createdKey && (
        <div className="rounded-panel border border-line-strong bg-raised p-4">
          <p className="text-sm font-medium text-ink">Copy your new key now</p>
          <p className="mt-1 text-sm text-ink-2">
            This is the only time it will be shown.
          </p>
          <code className="mt-3 block select-all break-all font-mono text-sm text-ink">
            {createdKey}
          </code>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button onClick={copy}>{copied ? "Copied" : "Copy key"}</Button>
            <Button
              onClick={() => {
                setCreatedKey(null);
                setCopied(false);
              }}
            >
              Done, hide key
            </Button>
          </div>
          <output className="sr-only">
            {copied ? "Key copied to clipboard" : ""}
          </output>
        </div>
      )}
      {initialKeys.length ? (
        <ul className="divide-y divide-line border-y border-line">
          {initialKeys.map((key) => (
            <li
              key={key.id}
              className="flex items-start justify-between gap-4 py-4"
            >
              <div className="min-w-0 text-sm">
                <p className="break-words font-medium text-ink">
                  {key.name || "Untitled key"}
                </p>
                {key.note && (
                  <p className="mt-0.5 break-words text-ink-2">{key.note}</p>
                )}
                <p className="mt-1 text-xs text-ink-2">
                  {key.isAdmin
                    ? "Global admin · Read + upload"
                    : key.canUpload
                      ? "Read + upload"
                      : "Read only"}
                </p>
                <p className="mt-1 text-xs tabular-nums text-ink-3">
                  Created {format(new Date(key.createdAt), "MMM d, yyyy")} ·{" "}
                  {key.lastUsedAt
                    ? `Last used ${format(new Date(key.lastUsedAt), "MMM d, yyyy")}`
                    : "Never used"}
                </p>
              </div>
              <Button
                size="sm"
                disabled={!!pending}
                aria-label={`Revoke ${key.name || "untitled key"}`}
                onClick={() => revoke(key)}
              >
                {pending === key.id ? (
                  <LoadingSpinner size="sm" label="Revoking…" />
                ) : (
                  "Revoke"
                )}
              </Button>
            </li>
          ))}
        </ul>
      ) : (
        !loadError && (
          <p className="py-3 text-sm text-ink-3">
            No keys yet. Create one to make your first request.
          </p>
        )
      )}
      <details className="rounded-panel border border-line bg-surface">
        <summary className="cursor-pointer px-4 py-3 text-sm font-medium text-ink">
          Create a key
        </summary>
        <form onSubmit={create} className="space-y-4 px-4 pb-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <FormInput
              label="Key name"
              placeholder="Portfolio"
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
            />
            <FormInput
              label="Note (optional)"
              placeholder="Where will you use it?"
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
          </div>
          <label className="flex items-center gap-2 text-sm text-ink-2">
            <input
              type="checkbox"
              className="size-4 accent-accent"
              checked={canUpload || isAdmin}
              disabled={isAdmin}
              onChange={(e) => setCanUpload(e.target.checked)}
            />
            Allow uploads to albums you can upload to
          </label>
          {isGlobalAdmin && (
            <label className="flex items-center gap-2 text-sm text-ink-2">
              <input
                type="checkbox"
                className="size-4 accent-accent"
                checked={isAdmin}
                onChange={(e) => setIsAdmin(e.target.checked)}
              />
              Global admin access, including private content and deletion
            </label>
          )}
          <Button
            type="submit"
            variant="primary"
            disabled={!!pending || !name.trim()}
          >
            {pending === "create" ? (
              <LoadingSpinner size="sm" label="Creating…" />
            ) : (
              "Create key"
            )}
          </Button>
        </form>
      </details>
    </section>
  );
}
