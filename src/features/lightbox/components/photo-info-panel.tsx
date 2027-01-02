"use client";

import { IconCheck, IconX } from "@tabler/icons-react";
import Link from "next/link";
import {
  type HTMLAttributes,
  type ReactNode,
  useEffect,
  useRef,
  useState,
} from "react";
import { profileOf } from "@/components/layout/nav";
import { useViewer } from "@/components/layout/viewer-provider";
import { scrolling } from "@/components/motion/flights";
import { Avatar } from "@/components/ui/avatar";
import { IconButton } from "@/components/ui/button";
import { Problem } from "@/components/ui/field";
import { GrowingText } from "@/components/ui/growing-text";
import { updateCaption } from "@/features/gallery/actions";
import { mediaDate } from "@/features/gallery/lib/layout";
import {
  type Comment,
  type Info,
  usePhotoInfo,
} from "@/features/lightbox/lib/photo-info";
import { TinyMap } from "@/features/map/components/tiny-map";
import { cn } from "@/lib/cn";
import type { MediaItem } from "@/lib/media-types";
import { plainError } from "@/lib/plain-error";
import { formatDayAndTime } from "@/lib/time";
import { CommentList, Composer } from "./comments";
import { People } from "./people";

/** Who took it, who's in it and what people said. */
export function PhotoInfoPanel({
  item,
  onClose,
  onPatched,
  drag,
}: {
  item: MediaItem;
  onClose: () => void;
  onPatched: (changes: Partial<MediaItem>) => void;
  /** Lets a phone pull the sheet down by its top. */
  drag: HTMLAttributes<HTMLElement>;
}) {
  const viewer = useViewer();
  const info = usePhotoInfo(item.id);
  const [replyTo, setReplyTo] = useState<Comment | null>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const canEdit = item.canDelete || viewer?.id === item.uploadedBy.id;
  // Another photo starts at the top again.
  // biome-ignore lint/correctness/useExhaustiveDependencies: per photo
  useEffect(() => {
    setReplyTo(null);
    scroller.current?.scrollTo(0, 0);
  }, [item.id]);

  const lat = item.latitude ?? info?.lat ?? null;
  const lng = item.longitude ?? info?.lng ?? null;
  const profile = profileOf(item.uploadedBy);

  return (
    <div className="flex h-full flex-col">
      <header
        {...drag}
        className="flex shrink-0 items-center gap-3 px-5 pb-3 pt-4 max-md:cursor-grab max-md:touch-none max-md:pt-6"
      >
        <span className="absolute left-1/2 top-2 h-1 w-10 -translate-x-1/2 rounded-full bg-line-strong md:hidden" />
        <Link
          href={profile}
          className="shrink-0"
          aria-label={item.uploadedBy.name}
        >
          <Avatar user={item.uploadedBy} />
        </Link>
        <div className="min-w-0 flex-1 text-sm">
          <Link
            href={profile}
            className="block truncate text-[15px] font-bold text-ink hover:underline"
          >
            {item.uploadedBy.name}
          </Link>
          <p className="truncate text-ink-2">
            {formatDayAndTime(mediaDate(item))}
          </p>
        </div>
        <IconButton label="Close info" onClick={onClose} className="-mr-2">
          <IconX size={20} stroke={2.75} />
        </IconButton>
      </header>

      <div
        ref={scroller}
        className="min-h-0 flex-1 overflow-y-auto overscroll-contain"
      >
        <Caption
          key={item.id}
          item={item}
          canEdit={canEdit}
          onPatched={onPatched}
        />
        {lat !== null && lng !== null ? (
          <div className="relative mx-5 mb-5 h-44 overflow-hidden rounded-2xl bg-raised">
            <TinyMap lat={lat} lng={lng} delay={340} />
            <Link
              href={`/map?photo=${item.id}`}
              aria-label="See it on the big map"
              className="absolute inset-0 z-[1]"
            />
          </div>
        ) : null}
        <Details item={item} info={info} />
        {info ? (
          <div key={`${item.id}-info`} className="animate-rise">
            <People mediaId={item.id} info={info} canEdit={canEdit} />
            <CommentList
              mediaId={item.id}
              info={info}
              onReply={(comment) => {
                setReplyTo(comment);
                document.getElementById("photo-comment")?.focus();
              }}
            />
          </div>
        ) : null}
      </div>

      <div className="shrink-0 px-3 pb-[max(0.75rem,var(--safe-bottom))] pt-2">
        <Composer
          key={item.id}
          mediaId={item.id}
          replyTo={replyTo}
          onReplyDone={() => setReplyTo(null)}
          onSent={() =>
            // After it's in the list.
            requestAnimationFrame(() =>
              [...(scroller.current?.querySelectorAll(".bubble") ?? [])]
                .at(-1)
                ?.scrollIntoView({ block: "nearest", behavior: scrolling() }),
            )
          }
        />
      </div>
    </div>
  );
}

function Details({ item, info }: { item: MediaItem; info: Info | null }) {
  const { width, height } = item;
  const megapixels = Math.round(((width ?? 0) * (height ?? 0)) / 1e6);
  return (
    <section aria-label="Details" className="px-5 pb-6">
      {info?.camera ? (
        <h3 className="lettering text-2xl leading-tight">{info.camera}</h3>
      ) : null}
      {info?.lens && info.lens !== info.camera ? (
        <p className="mt-0.5 text-sm text-ink-2">{info.lens}</p>
      ) : null}
      {info?.settings.length ? (
        <dl className="mt-3 flex flex-wrap gap-x-6 gap-y-2">
          {info.settings.map((part) => (
            <div key={part.label} className="flex flex-col-reverse">
              <dt className="text-[13px] text-ink-2">{part.label}</dt>
              <dd className="lettering text-xl leading-tight">{part.value}</dd>
            </div>
          ))}
        </dl>
      ) : null}
      <dl className={cn(info?.camera && "mt-3")}>
        <Row label="Taken">{formatDayAndTime(mediaDate(item))}</Row>
        <Row label="Album">
          <Link
            href={`/events/${item.event.slug}`}
            className="underline decoration-line-strong underline-offset-4 hover:decoration-ink"
          >
            {item.event.name}
          </Link>
        </Row>
        {width && height ? (
          <Row label="Size">
            {width} × {height}
            {megapixels ? `, ${megapixels} MP` : null}
          </Row>
        ) : null}
        <Row label="File">{item.filename}</Row>
      </dl>
    </section>
  );
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-6 py-1 text-[15px]">
      <dt className="shrink-0 text-ink-2">{label}</dt>
      <dd className="min-w-0 truncate text-right font-semibold">{children}</dd>
    </div>
  );
}

/** Write right on it. Saves when you're done, no buttons. */
function Caption({
  item,
  canEdit,
  onPatched,
}: {
  item: MediaItem;
  canEdit: boolean;
  onPatched: (changes: Partial<MediaItem>) => void;
}) {
  const saved = item.caption ?? "";
  const [value, setValue] = useState(saved);
  const [isSaved, setIsSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const look =
    "lettering block w-full text-2xl leading-snug [overflow-wrap:anywhere]";

  if (!canEdit) {
    return saved ? <p className={cn(look, "px-5 pb-5")}>{saved}</p> : null;
  }
  const save = async () => {
    const next = value.trim();
    if (next === saved) return;
    onPatched({ caption: next || null });
    const result = await updateCaption(item.id, next).catch(() => null);
    if (result?.success) return setIsSaved(true);
    onPatched({ caption: item.caption });
    setError(plainError(result?.error));
  };
  return (
    <div className="relative px-5 pb-4">
      <GrowingText
        aria-label="Caption"
        value={value}
        maxLength={500}
        enterKeyHint="done"
        placeholder="Write a caption"
        onChange={(event) => {
          setValue(event.target.value.replace(/\n/g, " "));
          setIsSaved(false);
          setError(null);
        }}
        onBlur={save}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            event.preventDefault();
            event.currentTarget.blur();
          } else if (event.key === "Escape") {
            event.preventDefault();
            setValue(saved);
          }
        }}
        className={cn(
          look,
          "resize-none bg-transparent pr-7 text-ink placeholder:text-ink-3",
        )}
      />
      {isSaved ? (
        <IconCheck
          size={20}
          stroke={3.5}
          aria-label="Saved"
          className="animate-pop absolute right-5 top-2 text-hc-green"
        />
      ) : null}
      <Problem>{error}</Problem>
    </div>
  );
}
