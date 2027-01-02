"use client";

import { useRef, useState } from "react";
import { still } from "@/components/motion/flights";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/dialog";
import { Problem, Switch } from "@/components/ui/field";
import { createApiKey, revokeApiKey } from "@/features/developer/actions";
import { useAction } from "@/hooks/use-action";
import { useCopy } from "@/hooks/use-copy";
import { formatDay } from "@/lib/time";
import { HangingKey } from "./hanging-key";
import { TryIt } from "./try-it";

export type OwnKey = {
  id: string;
  name: string | null;
  note: string | null;
  canUpload: boolean;
  isAdmin: boolean;
  createdAt: string;
  lastUsedAt: string | null;
};

/** Off the hook and down behind everything. */
const fallOff = (node: HTMLElement) =>
  node.animate(
    [
      { translate: "0 0", rotate: "0deg", opacity: 1 },
      { translate: "0 -14px", rotate: "-9deg", offset: 0.2 },
      { translate: "24px 70vh", rotate: "75deg", opacity: 0 },
    ],
    { duration: 560, easing: "ease-in", fill: "forwards" },
  );

/** Your keys on their hooks, a way to make one, and something to try it on. */
export function KeyWall({
  keys,
  isAdmin,
  album,
}: {
  keys: OwnKey[];
  isAdmin: boolean;
  /** A public album to use in examples. */
  album: string | null;
}) {
  const [secret, setSecret] = useState<string | null>(null);
  const [hidden, setHidden] = useState(false);
  const [doomed, setDoomed] = useState<OwnKey | null>(null);
  const wall = useRef<HTMLUListElement>(null);
  const [remove, { error }] = useAction(async (key: OwnKey) => {
    const node = wall.current?.querySelector<HTMLElement>(
      `[data-key="${key.id}"]`,
    );
    const fall = node && !still() ? fallOff(node) : null;
    const [result] = await Promise.all([revokeApiKey(key.id), fall?.finished]);
    if (!result.success) fall?.cancel();
    return result;
  });

  return (
    <div className="space-y-12">
      <section aria-label="Your keys">
        <Problem className="mb-3 mt-0">{error}</Problem>
        {keys.length > 0 ? (
          <ul ref={wall} className="-mx-2 mb-6 flex flex-wrap gap-y-5">
            {keys.map((key) => (
              <li
                key={key.id}
                data-key={key.id}
                className="key-hook flex w-1/2 flex-col items-center px-2 text-center text-[13px] text-ink-2 *:max-w-full *:truncate sm:w-44"
              >
                <HangingKey id={key.id} />
                <p className="mt-1 text-[15px] font-semibold text-ink">
                  {key.name || "No name"}
                </p>
                {key.note ? <p>{key.note}</p> : null}
                <p>
                  {key.isAdmin
                    ? "Can do everything"
                    : key.canUpload
                      ? "Looks and uploads"
                      : "Only looks"}
                </p>
                <p className="text-ink-3">
                  {key.lastUsedAt
                    ? `Used ${formatDay(key.lastUsedAt)}`
                    : `Made ${formatDay(key.createdAt)}`}
                </p>
                <button
                  type="button"
                  aria-label={`Delete ${key.name || "this key"}`}
                  onClick={() => setDoomed(key)}
                  className="mt-1 h-9 rounded-full px-3 font-semibold text-ink-3 hover:text-danger"
                >
                  Delete
                </button>
              </li>
            ))}
          </ul>
        ) : null}
        {secret && !hidden ? (
          <Secret secret={secret} onHide={() => setHidden(true)} />
        ) : null}
        <NewKey
          isAdmin={isAdmin}
          onMade={(key) => {
            setSecret(key);
            setHidden(false);
          }}
        />
      </section>
      <TryIt secret={secret} album={album} isAdmin={isAdmin} />
      {doomed ? (
        <ConfirmDialog
          title="Delete this key?"
          confirm="Delete it"
          cancel="Keep it"
          wait={0}
          onClose={() => setDoomed(null)}
          // You want to see it fall, so the dialog doesn't wait.
          onConfirm={() => void remove(doomed)}
        >
          Anything using "{doomed.name || "it"}" stops working right away.
        </ConfirmDialog>
      ) : null}
    </div>
  );
}

function Secret({ secret, onHide }: { secret: string; onHide: () => void }) {
  const [copied, copy] = useCopy();
  return (
    <div className="animate-pop mb-6 rounded-panel bg-ink p-5 text-outline">
      <p className="lettering text-2xl leading-tight">Copy it now</p>
      <p className="mt-1 text-sm opacity-70">You only see it once.</p>
      <code className="mt-4 block select-all break-all font-mono text-[15px] font-semibold">
        {secret}
      </code>
      <div className="mt-4 flex flex-wrap gap-2">
        <Button onClick={() => copy(secret)}>
          {copied ? "Copied!" : "Copy"}
        </Button>
        <button
          type="button"
          onClick={onHide}
          className="h-10 rounded-full px-4 text-sm font-semibold"
        >
          Hide it
        </button>
      </div>
    </div>
  );
}

const BLANK = { name: "", canUpload: false, isAdmin: false };

function NewKey({
  isAdmin,
  onMade,
}: {
  isAdmin: boolean;
  onMade: (secret: string) => void;
}) {
  const [key, setKey] = useState(BLANK);
  const [create, { pending, error }] = useAction(createApiKey, {
    onSuccess: (made) => {
      onMade(made.key);
      setKey(BLANK);
    },
  });
  return (
    <form action={() => void create(key)} className="max-w-xl">
      <div className="flex gap-2">
        <input
          aria-label="What's the key for?"
          placeholder="What's the key for?"
          value={key.name}
          maxLength={100}
          onChange={(event) => setKey({ ...key, name: event.target.value })}
          className="h-12 min-w-0 flex-1 rounded-full bg-raised px-5 text-[15px] text-ink placeholder:text-ink-3"
        />
        <Button
          type="submit"
          variant="primary"
          className="h-12 px-6"
          disabled={pending || !key.name.trim()}
        >
          Make a key
        </Button>
      </div>
      <Problem>{error}</Problem>
      {key.name.trim() ? (
        <div className="animate-rise px-2 pt-2">
          <Switch
            label="Let it upload"
            checked={key.canUpload || key.isAdmin}
            disabled={key.isAdmin}
            onChange={(canUpload) => setKey({ ...key, canUpload })}
          />
          {isAdmin ? (
            <Switch
              label="Let it do everything"
              hint="Private albums and deleting too."
              checked={key.isAdmin}
              onChange={(all) => setKey({ ...key, isAdmin: all })}
            />
          ) : null}
        </div>
      ) : null}
    </form>
  );
}
