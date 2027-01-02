"use client";

import { IconArrowRight, IconArrowsExchange } from "@tabler/icons-react";
import { type ReactNode, useEffect, useState } from "react";
import { Avatar } from "@/components/ui/avatar";
import { Button, IconButton } from "@/components/ui/button";
import { Combobox } from "@/components/ui/combobox";
import { Dialog } from "@/components/ui/dialog";
import {
  Checkbox,
  Field,
  Input,
  Problem,
  RadioCards,
} from "@/components/ui/field";
import { Spinner } from "@/components/ui/spinner";
import { mergeUsers } from "@/features/admin/actions";
import type { MergeField, MergeInput, MergeMove } from "@/features/admin/merge";
import type { AdminUser } from "@/features/admin/queries";
import { useAction } from "@/hooks/use-action";
import { useDebounced } from "@/hooks/use-debounced";
import { useQuery } from "@/hooks/use-query";
import { cn } from "@/lib/cn";
import { formatBytes } from "@/lib/format";
import type { QueryOutput } from "@/lib/query";

type Account = QueryOutput<"accounts">[number];
type Preview = QueryOutput<"mergePreview">;
type Choices = Omit<MergeInput, "sourceId" | "targetId"> & {
  uploadsIn: string[];
  mentionsIn: string[];
  attendanceIn: string[];
  move: MergeMove[];
  profile: MergeField[];
};

const MOVES: Record<MergeMove, string> = {
  likes: "Likes",
  comments: "Comments",
  commentLikes: "Likes on comments",
  reports: "Reports",
  blurRequests: "Blur requests",
  shareLinks: "Share links",
  apiKeys: "API keys",
  dataExports: "Data exports",
  adminRoles: "Albums and folders they run",
  createdEvents: "Albums they made",
  createdSeries: "Folders they made",
  pendingGrants: "Things waiting for a sign-up",
};
const ALL_MOVES = Object.keys(MOVES) as MergeMove[];

const FIELDS: Record<MergeField, string> = {
  name: "Real name",
  preferredName: "Name",
  handle: "Username",
  bio: "Bio",
  socialLinks: "Social links",
  storageLimit: "Storage",
};
const ALL_FIELDS = Object.keys(FIELDS) as MergeField[];

const PER_ALBUM = [
  { key: "uploadsIn", count: "uploads", label: "Uploads" },
  { key: "mentionsIn", count: "mentions", label: "Tags" },
  { key: "attendanceIn", count: "attendance", label: "Membership" },
] as const;

const LOGINS = [
  {
    value: "keep",
    label: "Keep both",
    hint: "Both accounts can sign in like before.",
  },
  {
    value: "notify",
    label: "Say it moved",
    hint: "The old one gets told to use the new one.",
  },
  {
    value: "alias",
    label: "Use the new one",
    hint: "Signing in with the old one opens the new one.",
  },
] as const;

const toggled = <T,>(list: readonly T[], item: T) =>
  list.includes(item) ? list.filter((one) => one !== item) : [...list, item];

function show(account: Preview["source"], field: MergeField) {
  const value = account[field];
  if (field === "storageLimit") {
    return Number(value) < 0 ? "Unlimited" : formatBytes(Number(value));
  }
  return value && typeof value === "object"
    ? Object.values(value).join(", ") || "Nothing"
    : String(value || "Nothing");
}

/** Everything that's there gets moved, until you say otherwise. */
const startWith = ({ albums }: Preview): Choices => {
  const having = (count: (typeof PER_ALBUM)[number]["count"]) =>
    albums.filter((album) => album[count].source > 0).map((album) => album.id);
  return {
    uploadsIn: having("uploads"),
    mentionsIn: having("mentions"),
    attendanceIn: having("attendance"),
    move: ALL_MOVES,
    profile: [],
    login: "keep",
    scrubSource: false,
  };
};

/** Puts one account into another. You pick what comes along. */
export function MergeDialog({
  user,
  onClose,
}: {
  user: AdminUser;
  onClose: () => void;
}) {
  const [from, setFrom] = useState<Account>(user);
  const [into, setInto] = useState<Account | null>(null);
  const preview = useQuery(
    "mergePreview",
    into && { sourceId: from.id, targetId: into.id },
  );
  const data =
    preview.data?.source.id === from.id && preview.data.target.id === into?.id
      ? preview.data
      : null;
  const [choices, setChoices] = useState<Choices | null>(null);
  useEffect(() => setChoices(data && startWith(data)), [data]);
  const [word, setWord] = useState("");
  const [merge, { pending, error }] = useAction(mergeUsers, {
    onSuccess: onClose,
  });

  return (
    <Dialog
      title="Merge users"
      size="lg"
      onClose={onClose}
      locked={pending}
      className="space-y-7"
      footer={
        into ? (
          <>
            <Button variant="ghost" onClick={() => setInto(null)}>
              Someone else
            </Button>
            <Button
              variant="delete"
              disabled={word !== "MERGE" || !choices}
              pending={pending && "Merging…"}
              onClick={() =>
                choices &&
                merge({ ...choices, sourceId: from.id, targetId: into.id })
              }
            >
              Merge them
            </Button>
          </>
        ) : undefined
      }
    >
      <div className="grid items-center gap-3 md:grid-cols-[1fr_auto_1fr]">
        <AccountCard title="This one goes" account={from} />
        <IconButton
          label="Swap them"
          disabled={!into}
          className="mx-auto"
          onClick={() => {
            if (!into) return;
            setFrom(into);
            setInto(from);
            setWord("");
          }}
        >
          <IconArrowsExchange size={20} stroke={2} />
        </IconButton>
        {into ? (
          <AccountCard title="Into this one" account={into} />
        ) : (
          <AccountPicker except={from.id} onPick={setInto} />
        )}
      </div>
      <Problem>{preview.error ?? error}</Problem>
      {into && !data && !preview.error ? <Spinner label="Looking" /> : null}
      {data && choices ? (
        <>
          <MergeChoices data={data} choices={choices} onChange={setChoices} />
          <Outcome data={data} choices={choices} />
          <Field label="Type MERGE to go on">
            <Input
              value={word}
              autoComplete="off"
              onChange={(event) => setWord(event.target.value)}
            />
          </Field>
        </>
      ) : null}
    </Dialog>
  );
}

const describe = ({ handle, slackId, hackclubId, email }: Account) =>
  [handle && `@${handle}`, slackId, hackclubId, email]
    .filter(Boolean)
    .join(" · ");

const AccountCard = ({
  title,
  account,
}: {
  title: string;
  account: Account;
}) => (
  <div className="min-w-0 rounded-panel bg-raised p-4">
    <p className="text-[13px]">{title}</p>
    <div className="mt-2 flex items-center gap-3">
      <Avatar user={account} size="sm" />
      <div className="min-w-0">
        <p className="truncate font-semibold text-ink">{account.name}</p>
        <p className="truncate text-[13px]">{describe(account)}</p>
      </div>
    </div>
  </div>
);

function AccountPicker({
  except,
  onPick,
}: {
  except: string;
  onPick: (account: Account) => void;
}) {
  const [text, setText] = useState("");
  const wanted = useDebounced(text.trim());
  const ready = text.trim().length > 1 && wanted.length > 1;
  const { data, loading, error } = useQuery(
    "accounts",
    ready ? { text: wanted, except } : null,
  );
  return (
    <Combobox
      autoFocus
      text={text}
      onText={setText}
      items={ready ? data : null}
      itemKey={(account) => account.id}
      onPick={onPick}
      loading={ready && loading}
      message={error ?? (ready && !loading ? "Can't find them." : null)}
      placeholder="Name, email, Slack ID…"
      renderItem={(account) => (
        <>
          <Avatar user={account} size="sm" />
          <span className="min-w-0">
            <span className="block truncate font-semibold text-ink">
              {account.name}
            </span>
            <span className="block truncate text-[13px] text-ink-2">
              {describe(account)}
            </span>
          </span>
        </>
      )}
    />
  );
}

const Part = ({
  title,
  actions,
  children,
}: {
  title: string;
  actions?: ReactNode;
  children: ReactNode;
}) => (
  <section>
    <div className="mb-3 flex items-center justify-between gap-3">
      <h3 className="lettering text-xl text-ink">{title}</h3>
      {actions}
    </div>
    {children}
  </section>
);

function MergeChoices({
  data,
  choices,
  onChange,
}: {
  data: Preview;
  choices: Choices;
  onChange: (choices: Choices) => void;
}) {
  const set = (changes: Partial<Choices>) =>
    onChange({ ...choices, ...changes });
  const everything = choices.move.length === ALL_MOVES.length;
  return (
    <>
      <Part title="Album by album">
        {data.albums.length === 0 ? (
          <p>Neither of them has anything in an album.</p>
        ) : (
          <div className="max-h-80 overflow-auto rounded-panel bg-raised">
            <table className="w-full text-left text-sm [&_td]:px-3 [&_td]:py-2 [&_th]:px-3 [&_th]:py-2 [&_th]:font-normal">
              <thead className="text-[13px]">
                <tr>
                  <th>Album</th>
                  {PER_ALBUM.map(({ key, label }) => (
                    <th key={key}>{label}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {data.albums.map((album) => (
                  <tr key={album.id}>
                    <td className="text-ink">{album.name}</td>
                    {PER_ALBUM.map(({ key, count, label }) => (
                      <td key={key} className="whitespace-nowrap tabular-nums">
                        <label className="flex items-center gap-2">
                          <Checkbox
                            aria-label={`Move ${label.toLowerCase()} in ${album.name}`}
                            disabled={album[count].source === 0}
                            checked={choices[key].includes(album.id)}
                            onChange={() =>
                              set({ [key]: toggled(choices[key], album.id) })
                            }
                          />
                          {album[count].source}
                          <IconArrowRight size={13} className="text-ink-3" />
                          {album[count].target}
                        </label>
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Part>
      <Part
        title="Everything else"
        actions={
          <Button
            size="sm"
            variant="ghost"
            onClick={() => set({ move: everything ? [] : ALL_MOVES })}
          >
            {everything ? "Pick none" : "Pick all"}
          </Button>
        }
      >
        <div className="grid gap-x-6 gap-y-2 sm:grid-cols-2 md:grid-cols-3">
          {ALL_MOVES.map((key) => (
            <label key={key} className="flex items-center gap-2.5 text-ink">
              <Checkbox
                checked={choices.move.includes(key)}
                onChange={() => set({ move: toggled(choices.move, key) })}
              />
              {MOVES[key]}
            </label>
          ))}
        </div>
      </Part>
      <Part title="Profile">
        <div className="space-y-2">
          {ALL_FIELDS.map((field) => (
            <label
              key={field}
              className="grid items-baseline gap-x-3 sm:grid-cols-[auto_8rem_1fr_1fr]"
            >
              <Checkbox
                checked={choices.profile.includes(field)}
                onChange={() =>
                  set({ profile: toggled(choices.profile, field) })
                }
              />
              <span className="text-ink">{FIELDS[field]}</span>
              <span className="truncate">Take: {show(data.source, field)}</span>
              <span className="truncate">
                Instead of: {show(data.target, field)}
              </span>
            </label>
          ))}
        </div>
      </Part>
      <Part title="Signing in">
        <RadioCards
          label="Signing in"
          name="login"
          value={choices.login}
          options={LOGINS}
          onChange={(login) => set({ login, scrubSource: false })}
        />
        {choices.login === "alias" ? (
          <label className="mt-3 flex items-center gap-2.5 px-3.5 text-ink">
            <Checkbox
              checked={choices.scrubSource}
              onChange={() => set({ scrubSource: !choices.scrubSource })}
            />
            Wipe the old account's profile
          </label>
        ) : null}
      </Part>
    </>
  );
}

/** Both accounts as they'll be afterwards. */
function Outcome({ data, choices }: { data: Preview; choices: Choices }) {
  const { login, scrubSource, profile } = choices;
  const totals = PER_ALBUM.map(({ key, count, label }) => {
    const sum = (side: "source" | "target", moved?: boolean) =>
      data.albums
        .filter(
          (album) =>
            moved === undefined || choices[key].includes(album.id) === moved,
        )
        .reduce((all, album) => all + album[count][side], 0);
    return {
      label,
      old: sum("source", false),
      now: sum("target") + sum("source", true),
    };
  });
  const side = (isOld: boolean) => {
    const taken = (field: MergeField) => !isOld && profile.includes(field);
    const wiped = isOld && scrubSource;
    const rows: [label: string, value: string, changed: boolean][] = [
      [
        "Signing in",
        isOld
          ? {
              keep: "Like before",
              notify: "Says it moved",
              alias: "Opens the new one",
            }[login]
          : "Like before",
        isOld && login !== "keep",
      ],
      [
        "Profile page",
        isOld && login !== "keep" ? "Goes to the new one" : "Like before",
        isOld && login !== "keep",
      ],
      ...ALL_FIELDS.map((field): [string, string, boolean] => [
        FIELDS[field],
        wiped
          ? "Wiped"
          : show(isOld || taken(field) ? data.source : data.target, field),
        wiped || taken(field),
      ]),
      ...totals.map((total): [string, string, boolean] => [
        total.label,
        String(isOld ? total.old : total.now),
        choices.uploadsIn.length +
          choices.mentionsIn.length +
          choices.attendanceIn.length >
          0,
      ]),
      [
        "Everything else",
        isOld
          ? `${ALL_MOVES.length - choices.move.length} of ${ALL_MOVES.length} kinds stay`
          : `${choices.move.length} kinds added`,
        choices.move.length > 0,
      ],
    ];
    return (
      <div className="min-w-0 rounded-panel bg-raised p-4">
        <p className="mb-2 font-semibold text-ink">
          {isOld ? "The old one" : "The new one"}
        </p>
        <dl className="space-y-1 text-sm">
          {rows.map(([label, value, changed]) => (
            <div key={label} className="flex justify-between gap-4">
              <dt className="shrink-0">{label}</dt>
              <dd
                className={cn(
                  "truncate text-right",
                  changed && (isOld ? "text-danger" : "text-hc-green"),
                )}
              >
                {value}
              </dd>
            </div>
          ))}
        </dl>
      </div>
    );
  };
  return (
    <Part title="Afterwards">
      <div className="grid gap-3 md:grid-cols-2">
        {side(true)}
        {side(false)}
      </div>
    </Part>
  );
}
