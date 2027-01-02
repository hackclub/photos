"use client";

import { IconCheck, IconX } from "@tabler/icons-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { scrolling } from "@/components/motion/flights";
import { GrowingText } from "@/components/ui/growing-text";
import { IconButton } from "@/components/ui/kit";
import UserAvatar from "@/components/ui/user-avatar";
import { mediaDate } from "@/features/gallery/lib/layout";
import { updateMediaCaption } from "@/features/gallery/media-actions";
import {
  type PhotoComment,
  usePhotoInfo,
} from "@/features/lightbox/lib/photo-info";
import TinyMap from "@/features/map/components/tiny-map";
import { cn } from "@/lib/cn";
import type { MediaItem } from "@/lib/media-types";
import { plainError } from "@/lib/plain-error";
import { CommentList, Composer } from "./comments";
import { People } from "./people";

type Viewer = { id: string; isAdmin: boolean } | null;

const dateFormat = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  year: "numeric",
  hour: "numeric",
  minute: "2-digit",
  timeZone: "UTC",
});

/** Who took it, who's in it and what people said. */
export function PhotoInfoPanel({
  item,
  viewer,
  onClose,
  onPatched,
  drag,
}: {
  item: MediaItem;
  viewer: Viewer;
  onClose: () => void;
  onPatched: (patch: Partial<MediaItem>) => void;
  /** Lets a phone pull the sheet down by its top. */
  drag?: React.HTMLAttributes<HTMLElement>;
}) {
  const info = usePhotoInfo(item.id);
  const [replyTo, setReplyTo] = useState<PhotoComment | null>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const canEdit = Boolean(
    viewer && (item.canDelete || viewer.id === item.uploadedBy.id),
  );
  // Another photo starts at the top again.
  // biome-ignore lint/correctness/useExhaustiveDependencies: per photo
  useEffect(() => {
    setReplyTo(null);
    scroller.current?.scrollTo(0, 0);
  }, [item.id]);

  // The map waits until the panel is done sliding in.
  const [settled, setSettled] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(true), 340);
    return () => clearTimeout(timer);
  }, []);
  const lat = item.latitude ?? info?.lat ?? null;
  const lng = item.longitude ?? info?.lng ?? null;
  const megapixels =
    item.width && item.height ? (item.width * item.height) / 1e6 : 0;

  return (
    <div className="flex h-full flex-col">
      <header
        {...drag}
        className="flex shrink-0 items-center gap-3 px-5 pb-3 pt-4 max-md:cursor-grab max-md:touch-none max-md:pt-6"
      >
        <span className="absolute left-1/2 top-2 h-1 w-10 -translate-x-1/2 rounded-full bg-line-strong md:hidden" />
        <Link
          href={`/users/${item.uploadedBy.handle || item.uploadedBy.id}`}
          className="shrink-0"
          aria-label={item.uploadedBy.name}
        >
          <UserAvatar user={item.uploadedBy} size="md" />
        </Link>
        <div className="min-w-0 flex-1 text-sm">
          <Link
            href={`/users/${item.uploadedBy.handle || item.uploadedBy.id}`}
            className="block truncate text-[15px] font-bold text-ink hover:underline"
          >
            {item.uploadedBy.name}
          </Link>
          <p className="truncate text-ink-2">
            {dateFormat.format(mediaDate(item))}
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
        {lat != null && lng != null ? (
          <div className="relative mx-5 mb-5 h-44 overflow-hidden rounded-2xl bg-raised">
            {settled ? <TinyMap lat={lat} lng={lng} /> : null}
            <Link
              href={`/map?photo=${item.id}`}
              aria-label="See it on the big map"
              className="absolute inset-0 z-[1]"
            />
          </div>
        ) : null}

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
                  <dd className="lettering text-xl leading-tight">
                    {part.value}
                  </dd>
                </div>
              ))}
            </dl>
          ) : null}
          <dl className={cn(info?.camera && "mt-3")}>
            <Row label="Taken">{dateFormat.format(mediaDate(item))}</Row>
            {item.event ? (
              <Row label="Album">
                <Link
                  href={`/events/${item.event.slug}`}
                  className="underline decoration-line-strong underline-offset-4 hover:decoration-ink"
                >
                  {item.event.name}
                </Link>
              </Row>
            ) : null}
            {megapixels ? (
              <Row label="Size">
                {item.width} × {item.height}
                {megapixels >= 1 ? `, ${Math.round(megapixels)} MP` : ""}
              </Row>
            ) : null}
            <Row label="File">{item.filename}</Row>
          </dl>
        </section>

        {info ? (
          <div key={`${item.id}-info`} className="animate-rise">
            <People
              mediaId={item.id}
              info={info}
              viewerId={viewer?.id ?? null}
              canEdit={canEdit}
            />
            <CommentList
              mediaId={item.id}
              info={info}
              viewer={viewer}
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
          viewer={viewer}
          replyTo={replyTo}
          onReplyDone={() => setReplyTo(null)}
          onSent={() =>
            // After it's in the list.
            requestAnimationFrame(() => {
              const mine = scroller.current?.querySelectorAll(".bubble");
              mine?.[mine.length - 1]?.scrollIntoView({
                block: "nearest",
                behavior: scrolling(),
              });
            })
          }
        />
      </div>
    </div>
  );
}

function Row({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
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
  onPatched: (patch: Partial<MediaItem>) => void;
}) {
  const [value, setValue] = useState(item.caption ?? "");
  const [state, setState] = useState<"idle" | "saved" | string>("idle");
  const look =
    "lettering block w-full text-2xl leading-snug [overflow-wrap:anywhere]";

  if (!canEdit) {
    return item.caption ? (
      <p className={cn(look, "px-5 pb-5")}>{item.caption}</p>
    ) : null;
  }
  const save = async () => {
    const next = value.trim();
    if (next === (item.caption ?? "")) return;
    const before = item.caption ?? null;
    onPatched({ caption: next || null });
    const result = await updateMediaCaption(item.id, next).catch(() => null);
    if (result?.success) setState("saved");
    else {
      onPatched({ caption: before });
      setState(plainError(result?.error));
    }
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
          setState("idle");
        }}
        onBlur={() => void save()}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            event.preventDefault();
            event.currentTarget.blur();
          } else if (event.key === "Escape") {
            event.stopPropagation();
            setValue(item.caption ?? "");
          }
        }}
        className={cn(
          look,
          "resize-none bg-transparent pr-7 text-ink placeholder:text-ink-3 ",
        )}
      />
      {state === "saved" ? (
        <IconCheck
          size={20}
          stroke={3.5}
          aria-label="Saved"
          className="animate-pop absolute right-5 top-2 text-hc-green"
        />
      ) : state !== "idle" ? (
        <p role="alert" className="mt-1 text-sm text-danger">
          {state}
        </p>
      ) : null}
    </div>
  );
}
