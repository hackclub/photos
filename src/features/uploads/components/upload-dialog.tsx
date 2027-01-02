"use client";

import { IconFilter2, IconX } from "@tabler/icons-react";
import {
  type CSSProperties,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import { IntentLink } from "@/components/layout/intent-link";
import { quirk, still } from "@/components/motion/flights";
import { buttonClass } from "@/components/ui/button-class";
import { IconButton } from "@/components/ui/kit";
import LoadingSpinner from "@/components/ui/loading-spinner";
import {
  getUploadTargets,
  type UploadTarget,
} from "@/features/gallery/actions";
import { thumbOfFile } from "@/features/gallery/lib/thumbs";
import { useUpload } from "./upload-provider";

const HAND = 6;
const monthYear = new Intl.DateTimeFormat("en-US", {
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});

/**
 * You've got photos in your hand; which album do they go in? They fly into the
 * one you press.
 */
export function UploadDialog({
  files,
  onClose,
}: {
  files: File[];
  onClose: () => void;
}) {
  const { addFiles } = useUpload();
  const [targets, setTargets] = useState<UploadTarget[] | null>(null);
  const [text, setText] = useState("");
  const hand = useRef<HTMLDivElement>(null);
  const sheet = useRef<HTMLDivElement>(null);
  const given = useRef(false);

  useEffect(() => {
    let gone = false;
    void getUploadTargets().then((list) => {
      if (!gone) setTargets(list);
    });
    return () => {
      gone = true;
    };
  }, []);

  const close = useCallback(() => {
    const away = still()
      ? null
      : sheet.current?.animate(
          [{}, { translate: "0 40px", scale: 0.94, opacity: 0 }],
          { duration: 150, easing: "ease-in", fill: "forwards" },
        );
    if (away) away.onfinish = onClose;
    else onClose();
  }, [onClose]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && close();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [close]);

  const give = (target: UploadTarget, button: HTMLElement) => {
    if (given.current) return;
    given.current = true;
    addFiles(files, target.id, { eventSlug: target.slug });
    const cover = button.querySelector("[data-cover]");
    const prints = [...(hand.current?.children ?? [])] as HTMLElement[];
    if (still() || !cover || prints.length === 0) return onClose();
    const to = cover.getBoundingClientRect();
    const from = prints.map((print) => print.getBoundingClientRect());
    prints.forEach((print, i) => {
      const box = from[i];
      const dx = to.x + to.width / 2 - box.x - box.width / 2;
      const dy = to.y + to.height / 2 - box.y - box.height / 2;
      print.animate(
        [
          { translate: "0 0", scale: 1, rotate: "0deg" },
          {
            translate: `${dx * 0.35 + 30}px ${dy * 0.35 - 46}px`,
            scale: 1.06,
            rotate: `${quirk(`${i}`) * 26}deg`,
            offset: 0.4,
          },
          {
            translate: `${dx}px ${dy}px`,
            scale: to.width / print.offsetWidth,
            rotate: "0deg",
          },
        ],
        {
          duration: 400,
          delay: i * 35,
          easing: "cubic-bezier(0.4, 0, 0.5, 1)",
          fill: "both",
        },
      );
    });
    const lands = 380 + prints.length * 35;
    cover.animate(
      [
        { scale: 1 },
        { scale: 1.3, offset: 0.35 },
        { scale: 0.94, offset: 0.7 },
        { scale: 1 },
      ],
      { duration: 280, delay: lands - 60, easing: "ease-out" },
    );
    setTimeout(close, lands + 120);
  };

  const words = text.trim().toLowerCase();
  const shown = (targets ?? []).filter((target) =>
    target.name.toLowerCase().includes(words),
  );

  return (
    <div className="fixed inset-0 z-[90] flex items-end justify-center sm:items-center sm:p-6">
      <button
        type="button"
        aria-label="Close"
        className="scrim absolute inset-0 bg-black/75"
        onClick={close}
      />
      <div
        ref={sheet}
        role="dialog"
        aria-modal="true"
        aria-label="Which album?"
        className="sheet relative flex max-h-[86dvh] w-full max-w-2xl flex-col rounded-t-[28px] bg-surface pb-(--safe-bottom) shadow-2xl sm:rounded-[28px]"
      >
        <div className="flex shrink-0 items-center gap-4 px-5 pb-2 pt-4 sm:px-6">
          <Hand files={files} at={hand} />
          <div className="min-w-0 flex-1">
            <h2 className="lettering text-2xl leading-tight text-ink">
              Which album?
            </h2>
            <p className="text-sm text-ink-2">
              For {files.length === 1 ? "this one" : `these ${files.length}`}
            </p>
          </div>
          <IconButton label="Close" onClick={close} className="-mr-2">
            <IconX size={20} stroke={2.5} />
          </IconButton>
        </div>

        {targets && targets.length > 8 ? (
          <label className="mx-5 mb-2 mt-1 flex h-11 shrink-0 items-center gap-2.5 rounded-full bg-raised px-4 ring-ink focus-within:bg-hover sm:mx-6">
            <IconFilter2 size={18} stroke={2.75} />
            <span className="sr-only">Find an album</span>
            <input
              data-search-input
              value={text}
              onChange={(event) => setText(event.target.value)}
              placeholder="Find an album"
              className="h-full min-w-0 flex-1 bg-transparent text-[15px] font-medium text-ink placeholder:text-ink-2"
            />
          </label>
        ) : null}

        <div className="min-h-40 overflow-y-auto overscroll-contain px-3 pb-4 sm:px-4">
          {targets === null ? (
            <div className="flex justify-center py-12">
              <LoadingSpinner />
            </div>
          ) : targets.length === 0 ? (
            <div className="flex flex-col items-center gap-4 py-10 text-center">
              <p className="text-[15px] text-ink-2">
                You're not in any albums yet. Join one first.
              </p>
              <IntentLink
                href="/events"
                onClick={onClose}
                className={buttonClass("primary")}
              >
                See albums
              </IntentLink>
            </div>
          ) : shown.length === 0 ? (
            <p className="py-10 text-center text-[15px] text-ink-2">
              No album called that
            </p>
          ) : (
            <ul className="grid sm:grid-cols-2">
              {shown.map((target) => (
                <li
                  key={target.id}
                  className="[contain-intrinsic-size:auto_4rem] [content-visibility:auto]"
                >
                  <button
                    type="button"
                    onClick={(event) => give(target, event.currentTarget)}
                    className="group flex w-full items-center gap-3 rounded-ctl px-2 py-2 text-left hover:bg-raised"
                  >
                    <span
                      data-cover
                      className="target-print size-12 shrink-0 overflow-hidden rounded-md bg-raised group-hover:bg-hover"
                      style={
                        {
                          "--turn": `${quirk(target.id) * 6}deg`,
                        } as CSSProperties
                      }
                    >
                      {target.cover ? (
                        <img
                          src={target.cover}
                          alt=""
                          loading="lazy"
                          decoding="async"
                          className="size-full object-cover"
                        />
                      ) : null}
                    </span>
                    <span className="min-w-0">
                      <span className="block truncate text-[15px] font-semibold text-ink">
                        {target.name}
                      </span>
                      {target.eventDate ? (
                        <span className="block text-[13px] text-ink-2">
                          {monthYear.format(new Date(target.eventDate))}
                        </span>
                      ) : null}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}

/** The photos you picked, held like cards. */
function Hand({
  files,
  at,
}: {
  files: File[];
  at: React.RefObject<HTMLDivElement | null>;
}) {
  const [thumbs, setThumbs] = useState<string[]>([]);
  useEffect(() => {
    let gone = false;
    const images = files
      .filter((file) => file.type.startsWith("image/"))
      .slice(0, HAND);
    for (const file of images) {
      void thumbOfFile(file).then((url) => {
        if (url && !gone) setThumbs((list) => [...list, url]);
      });
    }
    return () => {
      gone = true;
    };
  }, [files]);
  if (thumbs.length === 0) return null;
  const last = thumbs.length - 1;
  return (
    <div
      ref={at}
      aria-hidden="true"
      className="relative z-10 my-1 h-16 shrink-0 transition-[width] duration-300"
      style={{ width: 56 + last * 15 }}
    >
      {thumbs.map((url, i) => (
        <span
          key={url}
          className="absolute top-0 block will-change-transform"
          style={{ left: i * 15 }}
        >
          <img
            src={url}
            alt=""
            className="animate-pop h-16 w-14 rounded-md object-cover shadow-[0_3px_10px_rgb(0_0_0/0.55)]"
            style={{
              transform: `translateY(${Math.abs(i - last / 2) * 2}px) rotate(${(i - last / 2) * 6}deg)`,
            }}
          />
        </span>
      ))}
    </div>
  );
}
