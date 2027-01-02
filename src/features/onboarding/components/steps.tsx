"use client";

import { type ReactNode, useState } from "react";
import type { Jiggle } from "@/components/motion/jiggle";
import { Button } from "@/components/ui/button";
import { Jello } from "@/components/ui/jiggle-picker";
import { Spinner } from "@/components/ui/spinner";
import { NAME_FORM } from "./badge";
import type { Found } from "./onboarding";
import type { useHandle } from "./use-handle";

export const PROMISE = "I will be respectful";

const Title = ({ children }: { children: ReactNode }) => (
  <h1 className="lettering text-balance text-4xl leading-none md:text-5xl">
    {children}
  </h1>
);

export function NameStep({
  name,
  error,
  busy,
}: {
  name: ReturnType<typeof useHandle>;
  error: string | null;
  busy: boolean;
}) {
  return (
    <div className="face-step max-w-sm">
      <Title>Hey! Who are you?</Title>
      <p className="mt-3 text-[15px] text-ink-2">
        Write a username on your badge. People see that and your Slack picture,
        not your real name.
      </p>
      <p
        aria-live="polite"
        className="mt-4 flex h-6 items-center gap-2 text-[15px] font-semibold max-md:justify-center"
      >
        {error ? (
          <span className="text-danger">{error}</span>
        ) : name.isFree ? (
          `${name.value} is yours if you want it`
        ) : name.isChecking ? (
          <Spinner size="sm" />
        ) : null}
      </p>
      <Button
        type="submit"
        form={NAME_FORM}
        variant="primary"
        size="lg"
        className="mt-3"
        disabled={!name.isFree || busy}
      >
        That's me
      </Button>
      <p className="mt-6 text-[13px] text-ink-3 [&_a]:text-ink-2 [&_a:hover]:text-ink">
        By joining you agree to the{" "}
        <a href="https://hackclub.com/privacy-and-terms">privacy policy</a> and{" "}
        <a href="https://hackclub.com/conduct">code of conduct</a>.
      </p>
    </div>
  );
}

/** How many letters are right, from the start. */
function rightSoFar(value: string) {
  const wrong = [...PROMISE].findIndex(
    (letter, i) => value[i]?.toLowerCase() !== letter.toLowerCase(),
  );
  return wrong < 0 ? PROMISE.length : wrong;
}

export function PromiseStep({
  value,
  onChange,
  onKick,
  onSigned,
}: {
  value: string;
  onChange: (value: string) => void;
  onKick: (sideways: number, down?: number) => void;
  onSigned: () => void;
}) {
  const [cheated, setCheated] = useState(false);
  const [signed, setSigned] = useState(false);
  const type = (typed: string) => {
    setCheated(false);
    const right = rightSoFar(typed);
    const way = right % 2 ? 1 : -1;
    if (right > value.length) onKick(way * 14, 60);
    else if (typed.length > value.length) return onKick(way * 90);
    onChange(PROMISE.slice(0, right));
  };
  return (
    <form
      className="face-step max-w-md"
      onSubmit={(event) => {
        event.preventDefault();
        if (value !== PROMISE || signed) return;
        setSigned(true);
        onSigned();
      }}
    >
      <Title>Now sign it</Title>
      <p className="mt-3 text-[15px] text-ink-2">
        Be nice, don't post anything gross, and if someone doesn't want to be in
        a photo, listen to them. Type this:
      </p>
      <label className="relative mt-6 block cursor-text">
        <span
          aria-hidden="true"
          className="lettering block text-[1.7rem] leading-tight md:text-4xl"
        >
          {[...PROMISE].map((letter, i) => (
            <span
              key={i}
              data-on={i < value.length || undefined}
              data-next={i === value.length || undefined}
              className="promise-letter"
            >
              {letter === " " ? (
                <>
                  &nbsp;
                  <wbr />
                </>
              ) : (
                letter
              )}
            </span>
          ))}
        </span>
        <input
          aria-label={`Type "${PROMISE}"`}
          value={value}
          // biome-ignore lint/a11y/noAutofocus: typing is the whole step
          autoFocus
          spellCheck={false}
          autoCapitalize="off"
          autoComplete="off"
          autoCorrect="off"
          onChange={(event) => type(event.target.value)}
          onPaste={(event) => {
            event.preventDefault();
            setCheated(true);
            onKick(160);
          }}
          className="absolute inset-0 size-full cursor-text opacity-0"
        />
      </label>
      <p role="alert" className="mt-2 h-5 text-sm text-danger">
        {cheated ? "Nice try. Type it!" : null}
      </p>
      <Button
        type="submit"
        variant="primary"
        size="lg"
        className="mt-3"
        disabled={value !== PROMISE || signed}
      >
        Sign it
      </Button>
    </form>
  );
}

export function JiggleStep({
  onAnswer,
}: {
  onAnswer: (answer: Jiggle) => void;
}) {
  return (
    <div className="face-step max-w-md">
      <Title>Do you like jiggle?</Title>
      <Jello className="mt-5 h-auto w-44 rounded-xl max-md:mx-auto md:w-72" />
      <p className="mt-4 text-pretty text-[15px] text-ink-2">
        Photos here can wobble when you scroll and swing around on the map. Some
        people love it, some people get seasick.
      </p>
      <div className="mt-5 flex flex-wrap gap-2 max-md:justify-center">
        <Button variant="primary" size="lg" onClick={() => onAnswer("full")}>
          Yes, jiggle
        </Button>
        <Button size="lg" onClick={() => onAnswer("some")}>
          A bit
        </Button>
        <Button size="lg" onClick={() => onAnswer("little")}>
          No
        </Button>
      </div>
      <p className="mt-4 text-[13px] text-ink-3">
        You can change it in the menu whenever you like.
      </p>
    </div>
  );
}

function summaryOf(found: Found) {
  if (found === "no") {
    return "Find your events, join their albums and add your photos.";
  }
  if (found === "looking") {
    return "We're still looking for you. Your photos will be on your profile.";
  }
  if (found.count === 0) {
    return "Couldn't find you in any photos yet. When we do, they'll be on your profile.";
  }
  const names = found.events.slice(0, 3).map((event) => event.name);
  const more = found.eventCount - names.length;
  return `At ${names.join(", ")}${more > 0 ? ` and ${more} more` : ""}. Join the albums to see everything.`;
}

export function DoneStep({
  found,
  leaving,
  onEnter,
}: {
  found: Found;
  leaving: boolean;
  onEnter: () => void;
}) {
  const { count = 0, photos = [] } = typeof found === "string" ? {} : found;
  return (
    <div className="face-step max-w-md">
      <Title>
        {count > 0
          ? `Found you in ${count} photo${count === 1 ? "" : "s"}!`
          : "You're in!"}
      </Title>
      {photos.length > 0 ? (
        <ul className="mt-5 grid grid-cols-4 gap-2">
          {photos.slice(0, 8).map((photo, i) => (
            <li key={photo.id}>
              <img
                src={`/media/${photo.id}/thumbnail?size=sm`}
                alt=""
                onError={(event) => {
                  event.currentTarget.style.visibility = "hidden";
                }}
                className="dealt aspect-square w-full rounded-lg object-cover"
                style={{ animationDelay: `${i * 70}ms` }}
              />
            </li>
          ))}
        </ul>
      ) : null}
      <p className="mt-3 text-[15px] text-ink-2">{summaryOf(found)}</p>
      <Button
        variant="primary"
        size="lg"
        className="mt-6"
        disabled={leaving}
        onClick={onEnter}
      >
        Show me the photos
      </Button>
    </div>
  );
}
