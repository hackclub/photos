"use client";

import { IconX } from "@tabler/icons-react";
import {
  type CSSProperties,
  type RefObject,
  useEffect,
  useRef,
  useState,
} from "react";
import { quirk, still } from "@/components/motion/flights";
import { ButtonLink, IconButton } from "@/components/ui/button";
import { Modal } from "@/components/ui/dialog";
import { SearchInput } from "@/components/ui/field";
import { Spinner } from "@/components/ui/spinner";
import { thumbOfFile } from "@/features/gallery/lib/thumbs";
import { addFiles } from "@/features/uploads/lib/queue";
import { useQuery } from "@/hooks/use-query";
import type { QueryOutput } from "@/lib/query";

type Target = QueryOutput<"uploadTargets">[number];

/** Cards you can hold at once. */
const HAND = 6;
const SEARCH_FROM = 8;
const monthYear = new Intl.DateTimeFormat("en-US", {
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});

/** Throws the photos in your hand at an album. Returns when they're there. */
function throwInto(cover: Element, prints: HTMLElement[]) {
  const to = cover.getBoundingClientRect();
  const spots = prints.map((print) => print.getBoundingClientRect());
  prints.forEach((print, i) => {
    const dx = to.x + to.width / 2 - spots[i].x - spots[i].width / 2;
    const dy = to.y + to.height / 2 - spots[i].y - spots[i].height / 2;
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
    { scale: [1, 1.3, 0.94, 1] },
    {
      duration: 280,
      delay: lands - 60,
      easing: "ease-out",
    },
  );
  return lands;
}

/** You've got photos in your hand; which album do they go in? */
export function UploadDialog({
  files,
  onClose,
}: {
  files: File[];
  onClose: () => void;
}) {
  const { data: targets, error } = useQuery("uploadTargets", undefined);
  const [text, setText] = useState("");
  const hand = useRef<HTMLDivElement>(null);
  const given = useRef(false);

  const give = (target: Target, button: HTMLElement) => {
    if (given.current) return;
    given.current = true;
    addFiles(files, target.id, target.slug);
    const cover = button.querySelector("[data-cover]");
    const prints = [...(hand.current?.children ?? [])] as HTMLElement[];
    if (still() || !cover || prints.length === 0) return onClose();
    setTimeout(onClose, throwInto(cover, prints) + 160);
  };

  const words = text.trim().toLowerCase();
  const shown = targets?.filter((target) =>
    target.name.toLowerCase().includes(words),
  );

  return (
    <Modal
      onClose={onClose}
      aria-label="Which album?"
      className="items-end sm:items-center sm:p-6"
    >
      <div className="sheet relative flex max-h-[86dvh] w-full max-w-2xl flex-col rounded-t-[28px] bg-surface pb-(--safe-bottom) shadow-2xl sm:rounded-[28px]">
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
          <IconButton label="Close" onClick={onClose} className="-mr-2">
            <IconX size={20} stroke={2.5} />
          </IconButton>
        </div>
        {targets && targets.length > SEARCH_FROM ? (
          <SearchInput
            label="Find an album"
            value={text}
            onChange={(event) => setText(event.target.value)}
            className="mx-5 mb-2 mt-1 flex-none sm:mx-6"
          />
        ) : null}
        <div className="min-h-40 overflow-y-auto overscroll-contain px-3 pb-4 text-center text-[15px] text-ink-2 sm:px-4">
          {!shown ? (
            <div className="py-12">{error ?? <Spinner />}</div>
          ) : targets?.length === 0 ? (
            <div className="flex flex-col items-center gap-4 py-10">
              <p>You're not in any albums yet. Join one first.</p>
              <ButtonLink variant="primary" href="/events" onClick={onClose}>
                See albums
              </ButtonLink>
            </div>
          ) : shown.length === 0 ? (
            <p className="py-10">No album called that</p>
          ) : (
            <ul className="grid text-left sm:grid-cols-2">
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
                      <span className="block truncate font-semibold text-ink">
                        {target.name}
                      </span>
                      {target.eventDate ? (
                        <span className="block text-[13px]">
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
    </Modal>
  );
}

/** The photos you picked, held like cards. */
function Hand({
  files,
  at,
}: {
  files: File[];
  at: RefObject<HTMLDivElement | null>;
}) {
  const [thumbs, setThumbs] = useState<string[]>([]);
  useEffect(() => {
    let gone = false;
    setThumbs([]);
    const images = files.filter((file) => file.type.startsWith("image/"));
    for (const file of images.slice(0, HAND)) {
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
