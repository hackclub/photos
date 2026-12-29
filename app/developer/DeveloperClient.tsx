"use client";

import { format } from "date-fns";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { createApiKey, revokeApiKey } from "@/app/actions/api-keys";
import { HangingKey } from "@/components/developer/HangingKey";
import { TryIt } from "@/components/developer/TryIt";
import { still } from "@/components/motion/flights";
import ConfirmModal from "@/components/ui/ConfirmModal";
import { Button } from "@/components/ui/kit";
import { Switch } from "@/components/ui/Switch";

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
  album,
}: {
  initialKeys: ApiKey[];
  isGlobalAdmin: boolean;
  loadError?: string;
  /** A public album to use in examples. */
  album: string | null;
}) {
  const router = useRouter();
  const [name, setName] = useState("");
  const [canUpload, setCanUpload] = useState(false);
  const [isAdmin, setIsAdmin] = useState(false);
  const [secret, setSecret] = useState<string | null>(null);
  const [hidden, setHidden] = useState(false);
  const [pending, setPending] = useState(false);
  const [doomed, setDoomed] = useState<ApiKey | null>(null);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);
  const wall = useRef<HTMLUListElement>(null);

  async function create(event: React.FormEvent) {
    event.preventDefault();
    if (!name.trim() || pending) return;
    setPending(true);
    setError("");
    try {
      const result = await createApiKey(
        name.trim(),
        canUpload || isAdmin,
        "",
        isAdmin,
      );
      if (!result.success || !result.key) {
        setError("Couldn't make the key. Try again?");
        return;
      }
      setSecret(result.key);
      setHidden(false);
      setCopied(false);
      setName("");
      setCanUpload(false);
      setIsAdmin(false);
      router.refresh();
    } catch {
      setError("Couldn't make the key. Try again?");
    } finally {
      setPending(false);
    }
  }

  async function remove(key: ApiKey) {
    setDoomed(null);
    setError("");
    const node = wall.current?.querySelector<HTMLElement>(
      `[data-key="${key.id}"]`,
    );
    // Off the hook and down behind everything.
    const fall =
      node && !still()
        ? node.animate(
            [
              { translate: "0 0", rotate: "0deg", opacity: 1 },
              { translate: "0 -14px", rotate: "-9deg", offset: 0.2 },
              { translate: "24px 70vh", rotate: "75deg", opacity: 0 },
            ],
            { duration: 560, easing: "ease-in", fill: "forwards" },
          )
        : null;
    const back = () => {
      fall?.cancel();
      setError("Couldn't delete that key. Try again?");
    };
    try {
      const [result] = await Promise.all([
        revokeApiKey(key.id),
        fall?.finished,
      ]);
      if (!result.success) back();
      else router.refresh();
    } catch {
      back();
    }
  }

  async function copy() {
    if (!secret) return;
    try {
      await navigator.clipboard.writeText(secret);
      setCopied(true);
    } catch {
      setError("Couldn't copy it. Select it and copy it yourself.");
    }
  }

  return (
    <div className="space-y-12">
      <section aria-label="Your keys">
        {error || loadError ? (
          <p role="alert" className="mb-3 text-sm text-danger">
            {error || loadError}
          </p>
        ) : null}
        {initialKeys.length ? (
          <ul ref={wall} className="-mx-2 mb-6 flex flex-wrap gap-y-5">
            {initialKeys.map((key) => (
              <li
                key={key.id}
                data-key={key.id}
                className="key-hook flex w-1/2 flex-col items-center px-2 text-center sm:w-44"
              >
                <HangingKey id={key.id} />
                <p className="mt-1 max-w-full truncate text-[15px] font-semibold text-ink">
                  {key.name || "No name"}
                </p>
                {key.note ? (
                  <p className="max-w-full truncate text-[13px] text-ink-2">
                    {key.note}
                  </p>
                ) : null}
                <p className="text-[13px] text-ink-2">
                  {key.isAdmin
                    ? "Can do everything"
                    : key.canUpload
                      ? "Looks and uploads"
                      : "Only looks"}
                </p>
                <p className="text-[13px] text-ink-3">
                  {key.lastUsedAt
                    ? `Used ${format(new Date(key.lastUsedAt), "MMM d")}`
                    : `Made ${format(new Date(key.createdAt), "MMM d")}`}
                </p>
                <button
                  type="button"
                  aria-label={`Delete ${key.name || "this key"}`}
                  onClick={() => setDoomed(key)}
                  className="mt-1 h-9 rounded-full px-3 text-[13px] font-semibold text-ink-3 hover:text-danger"
                >
                  Delete
                </button>
              </li>
            ))}
          </ul>
        ) : null}

        {secret && !hidden ? (
          <div className="animate-pop mb-6 rounded-panel bg-ink p-5 text-outline">
            <p className="lettering text-2xl leading-tight">Copy it now</p>
            <p className="mt-1 text-sm opacity-70">You only see it once.</p>
            <code className="mt-4 block select-all break-all font-mono text-[15px] font-semibold">
              {secret}
            </code>
            <div className="mt-4 flex flex-wrap gap-2">
              <Button onClick={copy}>{copied ? "Copied!" : "Copy"}</Button>
              <button
                type="button"
                onClick={() => setHidden(true)}
                className="h-10 rounded-full px-4 text-sm font-semibold"
              >
                Hide it
              </button>
            </div>
          </div>
        ) : null}

        <form onSubmit={create} className="max-w-xl">
          <div className="flex gap-2">
            <input
              aria-label="What's the key for?"
              placeholder="What's the key for?"
              value={name}
              onChange={(event) => setName(event.target.value)}
              className="h-12 min-w-0 flex-1 rounded-full bg-raised px-5 text-[15px] text-ink placeholder:text-ink-3"
            />
            <Button
              type="submit"
              variant="primary"
              className="h-12 px-6"
              disabled={pending || !name.trim()}
            >
              Make a key
            </Button>
          </div>
          {name.trim() ? (
            <div className="animate-rise px-2 pt-2">
              <Switch
                label="Let it upload"
                checked={canUpload || isAdmin}
                disabled={isAdmin}
                onChange={setCanUpload}
              />
              {isGlobalAdmin ? (
                <Switch
                  label="Let it do everything"
                  hint="Private albums and deleting too."
                  checked={isAdmin}
                  onChange={setIsAdmin}
                />
              ) : null}
            </div>
          ) : null}
        </form>
      </section>

      <TryIt secret={secret} album={album} isAdmin={isGlobalAdmin} />

      <ConfirmModal
        isOpen={doomed !== null}
        onClose={() => setDoomed(null)}
        onConfirm={() => doomed && void remove(doomed)}
        title="Delete this key?"
        message={`Anything using "${doomed?.name || "it"}" stops working right away.`}
        confirmText="Delete it"
        cancelText="Keep it"
        timerSeconds={0}
        danger
      />
    </div>
  );
}
