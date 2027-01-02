"use client";

import { IconCheck, IconPlus, IconX } from "@tabler/icons-react";
import Link from "next/link";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { still } from "@/components/motion/flights";
import { Button } from "@/components/ui/kit";
import UserAvatar from "@/components/ui/user-avatar";
import {
  changePhotoInfo,
  loadPhotoInfo,
  type PhotoInfo,
} from "@/features/lightbox/lib/photo-info";
import {
  addMention,
  confirmFaceSuggestion,
  rejectFaceSuggestion,
  removeMention,
} from "@/features/lightbox/mention-actions";
import { searchUsers } from "@/features/users/actions";
import { cn } from "@/lib/cn";
import { plainError } from "@/lib/plain-error";
import type { PublicUser } from "@/lib/user-display";

const LEAN = [-5, 4, -3, 6, -6, 3];
const FACE = "!size-14 text-lg";

/**
 * Who's in the photo, as faces. Tap the plus and the people from the album
 * are right there; tap one and they hop up into the row.
 */
export function People({
  mediaId,
  info,
  viewerId,
  canEdit,
}: {
  mediaId: string;
  info: PhotoInfo;
  viewerId: string | null;
  canEdit: boolean;
}) {
  const [adding, setAdding] = useState(false);
  const [query, setQuery] = useState("");
  const [found, setFound] = useState<PublicUser[] | null>(null);
  const [error, setError] = useState("");
  const row = useRef<HTMLUListElement>(null);
  const hop = useRef<{ id: string; from: DOMRect } | null>(null);
  const text = query.trim();

  useEffect(() => {
    if (text.length < 2) {
      setFound(null);
      return;
    }
    let stale = false;
    const timer = setTimeout(async () => {
      const result = await searchUsers(text).catch(() => null);
      if (!stale) setFound(result?.users ?? []);
    }, 180);
    return () => {
      stale = true;
      clearTimeout(timer);
    };
  }, [text]);

  // From where you tapped it to its place in the row.
  useLayoutEffect(() => {
    const move = hop.current;
    if (!move) return;
    const face = row.current?.querySelector<HTMLElement>(
      `[data-face="${move.id}"]`,
    );
    if (!face) return;
    hop.current = null;
    if (still()) return;
    const to = face.getBoundingClientRect();
    const dx = move.from.x - to.x;
    const dy = move.from.y - to.y;
    face.animate(
      [
        { transform: `translate(${dx}px, ${dy}px)` },
        {
          transform: `translate(${dx * 0.4}px, ${dy * 0.4 - 46}px) rotate(-14deg) scale(1.25)`,
          offset: 0.5,
        },
        { transform: "scale(1.18, 0.8)", offset: 0.8 },
        { transform: "none" },
      ],
      { duration: 520, easing: "ease-in-out" },
    );
  });

  const taken = new Set(info.people.map((person) => person.id));
  const matches = info.around.filter(
    (person) =>
      !text ||
      `${person.name} ${person.handle ?? ""}`
        .toLowerCase()
        .includes(text.toLowerCase()),
  );
  const options = [
    ...new Map(
      [...matches, ...(found ?? [])].map((person) => [person.id, person]),
    ).values(),
  ]
    .filter((person) => !taken.has(person.id))
    .slice(0, 12);

  const add = async (person: PublicUser, from: DOMRect) => {
    setError("");
    setQuery("");
    hop.current = { id: person.id, from };
    changePhotoInfo(mediaId, (now) => ({
      ...now,
      people: [...now.people, person],
    }));
    const result = await addMention(mediaId, person.id).catch(() => null);
    if (result?.success) return;
    changePhotoInfo(mediaId, (now) => ({
      ...now,
      people: now.people.filter((one) => one.id !== person.id),
    }));
    setError(plainError(result?.error));
  };
  const remove = async (person: PublicUser) => {
    setError("");
    changePhotoInfo(mediaId, (now) => ({
      ...now,
      people: now.people.filter((one) => one.id !== person.id),
    }));
    const result = await removeMention(mediaId, person.id).catch(() => null);
    if (result?.success) return;
    setError(plainError(result?.error));
    void loadPhotoInfo(mediaId, true);
  };
  const answer = async (id: string, yes: boolean) => {
    setError("");
    const guess = info.suggestions.find((one) => one.id === id);
    changePhotoInfo(mediaId, (now) => ({
      ...now,
      suggestions: now.suggestions.filter((one) => one.id !== id),
      people: yes && guess ? [...now.people, guess.user] : now.people,
    }));
    const result = await (yes
      ? confirmFaceSuggestion(id)
      : rejectFaceSuggestion(id)
    ).catch(() => null);
    if (result?.success) return;
    setError(plainError(result?.error));
    void loadPhotoInfo(mediaId, true);
  };

  const mine = info.suggestions.find((one) => one.canConfirm);
  const guesses = info.suggestions.filter(
    (one) => !one.canConfirm && !taken.has(one.user.id),
  );
  if (!viewerId && !info.people.length && !guesses.length) return null;

  return (
    <section aria-label="People in this photo" className="px-5 pb-5">
      <ul ref={row} className="-mx-1 flex flex-wrap gap-y-3">
        {[...info.people, ...guesses.map((one) => one.user)].map(
          (person, i) => (
            <li key={person.id} className="group relative w-[4.5rem]">
              <Link
                href={`/users/${person.handle || person.id}`}
                className="flex flex-col items-center gap-1 text-center"
              >
                <span
                  data-face={person.id}
                  className="block transition-[rotate,scale] duration-300 ease-spring jiggly:group-hover:scale-110 jiggly:group-hover:rotate-0"
                  style={{ rotate: `${LEAN[i % LEAN.length]}deg` }}
                >
                  <UserAvatar user={person} className={FACE} />
                </span>
                <span className="w-full truncate px-0.5 text-[13px] font-semibold text-ink">
                  {person.name}
                </span>
              </Link>
              {taken.has(person.id) && (canEdit || viewerId === person.id) ? (
                <button
                  type="button"
                  aria-label={`Untag ${person.name}`}
                  onClick={() => void remove(person)}
                  className={cn(
                    "absolute -top-2 right-0 flex size-7 items-center justify-center rounded-full bg-ink text-outline transition-[opacity,scale] duration-200 ease-snap focus-visible:opacity-100",
                    adding
                      ? "opacity-100"
                      : "scale-75 opacity-0 group-hover:scale-100 group-hover:opacity-100 max-md:pointer-events-none",
                  )}
                >
                  <IconX size={14} stroke={3.5} />
                </button>
              ) : null}
            </li>
          ),
        )}
        {viewerId ? (
          <li className="w-[4.5rem]">
            <button
              type="button"
              aria-expanded={adding}
              onClick={() => {
                setAdding(!adding);
                setQuery("");
              }}
              className="flex w-full flex-col items-center gap-1 text-[13px] font-semibold text-ink-2 hover:text-ink"
            >
              <span
                className={cn(
                  "flex size-14 items-center justify-center rounded-full transition-colors",
                  adding ? "bg-ink text-outline" : "bg-raised",
                )}
              >
                {adding ? (
                  <IconCheck size={24} stroke={3} />
                ) : (
                  <IconPlus size={24} stroke={2.75} />
                )}
              </span>
              {adding ? "Done" : "Tag"}
            </button>
          </li>
        ) : null}
      </ul>

      {mine ? (
        <div className="animate-pop mt-4 flex items-center justify-between gap-3 rounded-panel bg-raised py-2 pl-4 pr-2">
          <p className="lettering text-xl leading-tight">Is this you?</p>
          <span className="flex gap-1">
            <Button variant="ghost" onClick={() => void answer(mine.id, false)}>
              Nope
            </Button>
            <Button
              variant="primary"
              onClick={() => void answer(mine.id, true)}
            >
              Yep
            </Button>
          </span>
        </div>
      ) : null}

      {adding ? (
        <div className="animate-rise mt-4">
          <input
            // biome-ignore lint/a11y/noAutofocus: opened by an explicit click, and never pops a phone keyboard up over the faces
            autoFocus={
              typeof window !== "undefined" &&
              window.matchMedia("(hover: hover)").matches
            }
            aria-label="Who is it?"
            value={query}
            autoComplete="off"
            enterKeyHint="done"
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Escape") {
                event.stopPropagation();
                setAdding(false);
              }
              if (event.key === "Enter" && text && options[0]) {
                add(options[0], event.currentTarget.getBoundingClientRect());
              }
            }}
            placeholder="Who is it?"
            className="h-11 w-full rounded-full border-2 border-transparent bg-raised px-4 text-base font-medium placeholder:text-ink-3 sm:text-[15px]"
          />
          <ul className="-mx-1 mt-3 flex flex-wrap gap-y-2">
            {options.map((person) => (
              <li key={person.id} className="animate-pop w-[4.5rem]">
                <button
                  type="button"
                  onClick={(event) =>
                    void add(
                      person,
                      (
                        event.currentTarget.firstElementChild as HTMLElement
                      ).getBoundingClientRect(),
                    )
                  }
                  className="group flex w-full flex-col items-center gap-1 rounded-ctl py-1 text-[13px] font-medium text-ink-2 hover:text-ink"
                >
                  <span className="transition-transform duration-300 ease-spring jiggly:group-hover:-translate-y-1 jiggly:group-hover:scale-110">
                    <UserAvatar user={person} className={FACE} />
                  </span>
                  <span className="w-full truncate px-0.5">{person.name}</span>
                </button>
              </li>
            ))}
          </ul>
          {text.length >= 2 && found && !options.length ? (
            <p className="px-1 text-sm text-ink-2">Can't find them.</p>
          ) : null}
        </div>
      ) : null}
      {error ? (
        <p role="alert" className="mt-2 text-sm text-danger">
          {error}
        </p>
      ) : null}
    </section>
  );
}
