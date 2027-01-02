"use client";

import { IconCheck } from "@tabler/icons-react";
import { useRouter } from "next/navigation";
import { type ReactNode, useEffect, useState } from "react";
import { Button, ButtonLink } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/dialog";
import { Input, Problem, RadioCards } from "@/components/ui/field";
import { GrowingText } from "@/components/ui/growing-text";
import { Spinner } from "@/components/ui/spinner";
import { findTakenSlugs } from "@/features/albums/actions";
import type { AlbumKind, Visibility } from "@/features/albums/input";
import { type Result, useAction } from "@/hooks/use-action";
import { useDebounced } from "@/hooks/use-debounced";
import { APP_URL } from "@/lib/constants";
import { slugify, slugTyping } from "@/lib/slug";

export const PATHS: Record<AlbumKind, { page: string; admin: string }> = {
  event: { page: "/events", admin: "/admin/events" },
  series: { page: "/series", admin: "/admin/series" },
};

export type Basics = {
  name: string;
  slug: string;
  description: string;
  visibility: Visibility;
};

/** What's missing, or null. */
export const problemWith = ({ name, slug }: Basics) =>
  !name.trim() ? "It needs a name." : !slug ? "It needs a link." : null;

/** The name and description, written the way the page will show them. */
export function BasicFields({
  kind,
  values,
  savedSlug,
  onChange,
}: {
  kind: AlbumKind;
  values: Basics;
  /** What its link is now, unless it's a new one. */
  savedSlug?: string;
  onChange: (changes: Partial<Basics>) => void;
}) {
  const { name, slug, description } = values;
  return (
    <div>
      <GrowingText
        aria-label="Name"
        value={name}
        required
        placeholder={kind === "event" ? "Album name" : "Folder name"}
        autoFocus={!savedSlug}
        maxLength={120}
        onChange={(event) => {
          const next = event.target.value.replace(/\n/g, "");
          // The link follows the name until you write your own.
          const follows = !savedSlug && slug === slugify(name);
          onChange({ name: next, ...(follows && { slug: slugify(next) }) });
        }}
        onKeyDown={(event) => {
          if (event.key === "Enter") event.preventDefault();
        }}
        className="lettering block w-full resize-none bg-transparent pb-1 text-[2.5rem] leading-[1.2] text-ink placeholder:text-ink-3 sm:text-6xl"
      />
      <SlugField
        kind={kind}
        value={slug}
        saved={savedSlug}
        onChange={(next) => onChange({ slug: next })}
      />
      <GrowingText
        aria-label="Description"
        value={description}
        maxLength={5000}
        placeholder="Say something about it"
        onChange={(event) => onChange({ description: event.target.value })}
        className="mt-2 block min-h-12 w-full resize-none bg-transparent py-2 text-base text-ink placeholder:text-ink-3"
      />
    </div>
  );
}

/** Says right away whether another one uses this link. */
function SlugField({
  kind,
  value,
  saved,
  onChange,
}: {
  kind: AlbumKind;
  value: string;
  saved?: string;
  onChange: (slug: string) => void;
}) {
  const wanted = useDebounced(value, 350);
  const [answer, setAnswer] = useState<{
    slug: string;
    taken: boolean;
  } | null>(null);
  useEffect(() => {
    if (!wanted || wanted === saved) return;
    let stale = false;
    void findTakenSlugs(kind, [wanted]).then(({ taken }) => {
      if (taken && !stale) setAnswer({ slug: wanted, taken: taken.length > 0 });
    });
    return () => {
      stale = true;
    };
  }, [wanted, saved, kind]);
  const isNew = value !== "" && value !== saved;
  const taken = answer?.slug === value ? answer.taken : null;
  return (
    <div>
      <Input
        aria-label="Link"
        aria-invalid={isNew && taken === true}
        value={value}
        placeholder="its-name"
        autoComplete="off"
        autoCapitalize="off"
        spellCheck={false}
        onChange={(event) => onChange(slugTyping(event.target.value))}
        onBlur={() => onChange(slugify(value))}
        prefix={
          <>
            <span className="max-sm:hidden">
              {APP_URL.replace(/^https?:\/\//, "")}
            </span>
            {PATHS[kind].page}/
          </>
        }
        suffix={
          !isNew || taken ? null : taken === null ? (
            <Spinner size="sm" />
          ) : (
            <IconCheck size={18} stroke={3} className="text-hc-green" />
          )
        }
      />
      {isNew && taken ? (
        <Problem>Another one already uses that.</Problem>
      ) : saved && isNew ? (
        <p className="mt-2 text-sm text-ink-2">Old links will stop working.</p>
      ) : null}
    </div>
  );
}

const VISIBILITIES = [
  { value: "public", label: "Public", hint: "Anyone can see it." },
  { value: "unlisted", label: "Unlisted", hint: "Only people with the link." },
  {
    value: "auth_required",
    label: "Members only",
    hint: "You have to be signed in.",
  },
] as const;

export const VISIBILITY_LABELS = Object.fromEntries(
  VISIBILITIES.map(({ value, label }) => [value, label]),
) as Record<Visibility, string>;

export const VisibilityField = ({
  value,
  onChange,
}: {
  value: Visibility;
  onChange: (value: Visibility) => void;
}) => (
  <RadioCards
    label="Visibility"
    name="visibility"
    value={value}
    options={VISIBILITIES}
    onChange={onChange}
  />
);

export function FormSection({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <section className="space-y-4 py-5">
      <h2 className="lettering text-2xl leading-tight text-ink">{title}</h2>
      {children}
    </section>
  );
}

/** One centred column, and a bar that stays at the bottom. */
export function FormPage({
  kind,
  banner,
  children,
  save,
  saving,
  error,
  onSave,
}: {
  kind: AlbumKind;
  banner?: ReactNode;
  children: ReactNode;
  /** On the button. */
  save: string;
  saving: string | false;
  error: string | null;
  onSave: () => void;
}) {
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        onSave();
      }}
      className="mx-auto w-full max-w-2xl px-4 pt-5 sm:px-6"
    >
      {banner}
      {children}
      <div className="save-bar sticky bottom-0 z-10 -mx-4 mt-6 flex items-center justify-end gap-2 bg-canvas px-4 pb-[max(0.75rem,var(--safe-bottom))] pt-3 sm:-mx-6 sm:px-6">
        <Problem className="mr-auto mt-0">{error}</Problem>
        <ButtonLink variant="ghost" href={PATHS[kind].admin}>
          Cancel
        </ButtonLink>
        <Button type="submit" variant="primary" pending={saving}>
          {save}
        </Button>
      </div>
    </form>
  );
}

export function DeleteSection({
  kind,
  name,
  note,
  warning,
  onDelete,
}: {
  kind: AlbumKind;
  name: string;
  note: string;
  warning: string;
  onDelete: () => Promise<Result>;
}) {
  const router = useRouter();
  const [asking, setAsking] = useState(false);
  const what = kind === "event" ? "album" : "folder";
  return (
    <section className="mt-6 flex flex-wrap items-center justify-between gap-4 rounded-panel bg-surface p-5">
      <div className="min-w-0">
        <h2 className="lettering text-xl leading-tight text-danger">
          Delete {what}
        </h2>
        <p className="mt-0.5 text-[13px] text-ink-2">{note}</p>
      </div>
      <Button variant="danger" onClick={() => setAsking(true)}>
        Delete {what}
      </Button>
      {asking ? (
        <ConfirmDialog
          title={`Delete this ${what}?`}
          confirm={`Delete ${what}`}
          pending="Deleting…"
          onClose={() => setAsking(false)}
          onConfirm={async () => {
            const result = await onDelete();
            if (result && !result.success) return result;
            router.push(PATHS[kind].admin);
          }}
        >
          "{name}" {warning}
        </ConfirmDialog>
      ) : null}
    </section>
  );
}

/** Saves, then goes to the page it made. */
export function useSave<V extends Basics>(
  kind: AlbumKind,
  values: V,
  action: (
    values: V,
  ) => Promise<{ success: boolean; error?: string; slug?: string }>,
) {
  const router = useRouter();
  return useAction(async () => {
    const problem = problemWith(values);
    if (problem) return { success: false, error: problem };
    const result = await action(values);
    if (!result.success) return result;
    router.push(`${PATHS[kind].page}/${result.slug ?? values.slug}`);
  });
}
