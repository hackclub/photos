"use client";

import { IconCheck, IconPlus, IconX } from "@tabler/icons-react";
import Link from "next/link";
import { useLayoutEffect, useRef, useState } from "react";
import { profileOf } from "@/components/layout/nav";
import { useViewer } from "@/components/layout/viewer-provider";
import { still } from "@/components/motion/flights";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { control, Problem } from "@/components/ui/field";
import {
  addMention,
  removeMention,
  reviewFaceSuggestion,
} from "@/features/lightbox/actions";
import {
  changePhotoInfo,
  type Info,
  loadPhotoInfo,
} from "@/features/lightbox/lib/photo-info";
import { useDebounced } from "@/hooks/use-debounced";
import { useQuery } from "@/hooks/use-query";
import { cn } from "@/lib/cn";
import { plainError } from "@/lib/plain-error";
import type { PublicUser } from "@/lib/user-display";

const LEAN = [-5, 4, -3, 6, -6, 3];
const FACE = "size-14 text-lg";
const MOST_OPTIONS = 12;

/** From where you tapped a face to its place in the row. */
function hopTo(face: HTMLElement, from: DOMRect) {
  const to = face.getBoundingClientRect();
  const dx = from.x - to.x;
  const dy = from.y - to.y;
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
}

/** Everyone who's tagged: shown right away, and taken back if it fails. */
function useTags(mediaId: string) {
  const [error, setError] = useState<string | null>(null);
  const change = async (
    show: (info: Info) => Info,
    save: () => Promise<{ success: boolean; error?: string }>,
  ) => {
    setError(null);
    changePhotoInfo(mediaId, show);
    const result = await save().catch(() => null);
    if (result?.success) return;
    setError(plainError(result?.error));
    loadPhotoInfo(mediaId, true);
  };
  return {
    error,
    add: (person: PublicUser) =>
      change(
        (info) => ({ ...info, people: [...info.people, person] }),
        () => addMention(mediaId, person.id),
      ),
    remove: ({ id }: PublicUser) =>
      change(
        (info) => ({
          ...info,
          people: info.people.filter((one) => one.id !== id),
        }),
        () => removeMention(mediaId, id),
      ),
    answer: (guess: Info["suggestions"][number], isMe: boolean) =>
      change(
        (info) => ({
          ...info,
          suggestions: info.suggestions.filter((one) => one.id !== guess.id),
          people: isMe ? [...info.people, guess.user] : info.people,
        }),
        () => reviewFaceSuggestion(guess.id, isMe),
      ),
  };
}

/**
 * Who's in the photo, as faces. Tap the plus and the people from the album
 * are right there; tap one and they hop up into the row.
 */
export function People({
  mediaId,
  info,
  canEdit,
}: {
  mediaId: string;
  info: Info;
  canEdit: boolean;
}) {
  const viewer = useViewer();
  const tags = useTags(mediaId);
  const [adding, setAdding] = useState(false);
  const row = useRef<HTMLUListElement>(null);
  const hop = useRef<{ id: string; from: DOMRect } | null>(null);
  useLayoutEffect(() => {
    const face =
      hop.current &&
      row.current?.querySelector<HTMLElement>(
        `[data-face="${hop.current.id}"]`,
      );
    if (!face || !hop.current) return;
    if (!still()) hopTo(face, hop.current.from);
    hop.current = null;
  });

  const tagged = new Set(info.people.map((person) => person.id));
  const isMe = info.suggestions.find((one) => one.canConfirm);
  const guesses = info.suggestions.filter(
    (one) => !one.canConfirm && !tagged.has(one.user.id),
  );
  const faces = [...info.people, ...guesses.map((one) => one.user)];
  if (!viewer && faces.length === 0) return null;

  return (
    <section aria-label="People in this photo" className="px-5 pb-5">
      <ul ref={row} className="-mx-1 flex flex-wrap gap-y-3">
        {faces.map((person, i) => (
          <li key={person.id} className="group relative w-[4.5rem]">
            <Link
              href={profileOf(person)}
              className="flex flex-col items-center gap-1 text-center"
            >
              <span
                data-face={person.id}
                className="block transition-[rotate,scale] duration-300 ease-spring jiggly:group-hover:scale-110 jiggly:group-hover:rotate-0"
                style={{ rotate: `${LEAN[i % LEAN.length]}deg` }}
              >
                <Avatar user={person} className={FACE} />
              </span>
              <span className="w-full truncate px-0.5 text-[13px] font-semibold text-ink">
                {person.name}
              </span>
            </Link>
            {tagged.has(person.id) && (canEdit || viewer?.id === person.id) ? (
              <button
                type="button"
                aria-label={`Untag ${person.name}`}
                onClick={() => tags.remove(person)}
                className={cn(
                  "absolute -top-2 right-0 flex size-7 items-center justify-center rounded-full bg-ink text-outline transition-[opacity,scale] duration-200 ease-snap focus-visible:opacity-100",
                  !adding &&
                    "scale-75 opacity-0 group-hover:scale-100 group-hover:opacity-100 max-md:pointer-events-none",
                )}
              >
                <IconX size={14} stroke={3.5} />
              </button>
            ) : null}
          </li>
        ))}
        {viewer ? (
          <li className="w-[4.5rem]">
            <button
              type="button"
              aria-expanded={adding}
              onClick={() => setAdding(!adding)}
              className="group flex w-full flex-col items-center gap-1 text-[13px] font-semibold text-ink-2 hover:text-ink"
            >
              <span className="flex size-14 items-center justify-center rounded-full bg-raised transition-colors group-aria-expanded:bg-ink group-aria-expanded:text-outline">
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

      {isMe ? (
        <div className="animate-pop mt-4 flex items-center justify-between gap-3 rounded-panel bg-raised py-2 pl-4 pr-2">
          <p className="lettering text-xl leading-tight">Is this you?</p>
          <span className="flex gap-1">
            <Button variant="ghost" onClick={() => tags.answer(isMe, false)}>
              Nope
            </Button>
            <Button variant="primary" onClick={() => tags.answer(isMe, true)}>
              Yep
            </Button>
          </span>
        </div>
      ) : null}

      {adding ? (
        <Tagger
          around={info.around}
          tagged={tagged}
          onPick={(person, from) => {
            hop.current = { id: person.id, from };
            void tags.add(person);
          }}
          onClose={() => setAdding(false)}
        />
      ) : null}
      <Problem>{tags.error}</Problem>
    </section>
  );
}

function Tagger({
  around,
  tagged,
  onPick,
  onClose,
}: {
  around: PublicUser[];
  tagged: ReadonlySet<string>;
  onPick: (person: PublicUser, from: DOMRect) => void;
  onClose: () => void;
}) {
  const [query, setQuery] = useState("");
  const text = query.trim().toLowerCase();
  const wanted = useDebounced(text, 180);
  const { data: found } = useQuery("people", wanted.length > 1 ? wanted : null);
  const nearby = around.filter((person) =>
    `${person.name} ${person.handle ?? ""}`.toLowerCase().includes(text),
  );
  const everyone = [...nearby, ...(text.length > 1 ? (found ?? []) : [])];
  const options = [
    ...new Map(everyone.map((person) => [person.id, person])).values(),
  ]
    .filter((person) => !tagged.has(person.id))
    .slice(0, MOST_OPTIONS);

  const pick = (person: PublicUser, from: Element) => {
    setQuery("");
    onPick(person, from.getBoundingClientRect());
  };
  return (
    <div className="animate-rise mt-4">
      <input
        // biome-ignore lint/a11y/noAutofocus: you just asked for it, and it never pops a phone's keyboard up over the faces
        autoFocus={window.matchMedia("(hover: hover)").matches}
        aria-label="Who is it?"
        placeholder="Who is it?"
        value={query}
        autoComplete="off"
        enterKeyHint="done"
        onChange={(event) => setQuery(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Escape") {
            event.preventDefault();
            onClose();
          } else if (event.key === "Enter" && text && options[0]) {
            pick(options[0], event.currentTarget);
          }
        }}
        className={cn(control, "h-11 rounded-full px-4")}
      />
      <ul className="-mx-1 mt-3 flex flex-wrap gap-y-2">
        {options.map((person) => (
          <li key={person.id} className="animate-pop w-[4.5rem]">
            <button
              type="button"
              onClick={({ currentTarget }) =>
                pick(person, currentTarget.firstElementChild ?? currentTarget)
              }
              className="group flex w-full flex-col items-center gap-1 rounded-ctl py-1 text-[13px] font-medium text-ink-2 hover:text-ink"
            >
              <span className="transition-transform duration-300 ease-spring jiggly:group-hover:-translate-y-1 jiggly:group-hover:scale-110">
                <Avatar user={person} className={FACE} />
              </span>
              <span className="w-full truncate px-0.5">{person.name}</span>
            </button>
          </li>
        ))}
      </ul>
      {text.length > 1 && found && options.length === 0 ? (
        <p className="px-1 text-sm text-ink-2">Can't find them.</p>
      ) : null}
    </div>
  );
}
