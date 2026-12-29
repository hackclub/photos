"use client";

import { track } from "@vercel/analytics";
import { usePathname, useRouter } from "next/navigation";
import {
  type ComponentType,
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { still } from "@/components/motion/flights";
import { useAuth } from "@/components/providers/AuthProvider";
import { useUpload } from "@/components/providers/UploadProvider";
import { Button } from "@/components/ui/kit";
import { cn } from "@/lib/cn";
import { Doodle, type Mood } from "./Doodle";
import type IncludesMeDrawer from "./IncludesMeDrawer";

type Drawer = ComponentType<Parameters<typeof IncludesMeDrawer>[0]>;
type Stage = "waiting" | "asking" | "yes" | "drawer" | "over";
const KEY = "face-nudge";
/** Let people look at photos first. */
const SETTLE = 15_000;
/** The no button says the first one, and another one each time you hover. */
const NO = "Back off";
const RUDER = [
  "Skedaddle",
  "Shoo",
  "Leave me alone",
  "Buzz off",
  "Scram",
  "Go bother Tom",
  "Get lost",
];

/** Looking around, and not in the middle of something. */
const free = () =>
  document.visibilityState === "visible" &&
  document.body.style.overflow !== "hidden" &&
  !document.querySelector("[role=dialog], [aria-expanded=true]") &&
  !document.activeElement?.closest("input, textarea, [contenteditable=true]");

/**
 * Once ever, for people who never scanned their face: a sad little face in the
 * corner that can't find them. Say yes and it cheers up and flies into its
 * place in the real scan dialog.
 */
export function FaceNudge() {
  const { user } = useAuth();
  const { files } = useUpload();
  const pathname = usePathname() ?? "/";
  const router = useRouter();
  const [stage, setStage] = useState<Stage>("waiting");
  const [mood, setMood] = useState<Mood>("sad");
  const [Drawer, setDrawer] = useState<Drawer | null>(null);
  const [no, setNo] = useState(NO);
  const hovers = useRef(0);
  const card = useRef<HTMLElement>(null);
  const face = useRef<HTMLDivElement>(null);
  const flyer = useRef<HTMLDivElement>(null);
  const from = useRef<DOMRect | null>(null);

  const looking =
    pathname === "/" || /^\/(events|series|users)(\/|$)/.test(pathname);
  const okay = useEffectEvent(
    () => looking && files.length === 0 && Boolean(user?.handle) && free(),
  );
  const id = user?.id;
  useEffect(() => {
    if (!id) return;
    try {
      if (localStorage.getItem(KEY) === id) return;
    } catch {}
    let timer: ReturnType<typeof setTimeout>;
    let gone = false;
    const ask = async () => {
      if (!okay()) {
        timer = setTimeout(ask, 4000);
        return;
      }
      // The next step has to be there the moment they say yes.
      const drawer = await import("./IncludesMeDrawer").catch(() => null);
      if (!drawer || gone) return;
      const answer = await fetch("/api/face/nudge", { method: "POST" })
        .then((response) => (response.ok ? response.json() : null))
        .catch(() => null);
      if (answer?.done) {
        try {
          localStorage.setItem(KEY, id);
        } catch {}
      }
      if (!answer?.show || gone) return;
      setDrawer(() => drawer.default);
      setStage("asking");
      track("face_nudge_shown");
    };
    timer = setTimeout(ask, SETTLE);
    return () => {
      gone = true;
      clearTimeout(timer);
    };
  }, [id]);

  const refuse = () => {
    track("face_nudge_no", { word: no });
    const node = card.current;
    if (!node || still()) return setStage("over");
    node.animate(
      [
        { translate: "0 0" },
        { translate: "0 -8px", offset: 0.25 },
        { translate: "0 calc(100% + 8rem)", rotate: "5deg" },
      ],
      { duration: 380, easing: "ease-in", fill: "forwards" },
    ).onfinish = () => setStage("over");
  };
  const yes = () => {
    if (stage !== "asking") return;
    track("face_nudge_yes");
    setMood("happy");
    setStage("yes");
    // It needs a moment to be happy about it.
    setTimeout(
      () => {
        from.current = face.current?.getBoundingClientRect() ?? null;
        setStage("drawer");
      },
      still() ? 0 : 480,
    );
  };

  // From the corner into the dialog, in one go: a copy flies, and the face
  // that's really there waits until it lands.
  useLayoutEffect(() => {
    const node = flyer.current;
    const start = from.current;
    if (stage !== "drawer" || !node || !start || still()) return;
    const spot = document.querySelector<HTMLElement>("[data-face-spot]");
    if (!spot) return;
    const end = spot.getBoundingClientRect();
    node.style.cssText = `display:block;left:${end.x}px;top:${end.y}px;width:${end.width}px;height:${end.height}px`;
    spot.style.visibility = "hidden";
    const dx = start.x + start.width / 2 - end.x - end.width / 2;
    const dy = start.y + start.height / 2 - end.y - end.height / 2;
    const size = start.width / end.width;
    const flight = node.animate(
      [
        {
          translate: `${dx}px ${dy}px`,
          scale: size,
          rotate: "0deg",
          easing: "cubic-bezier(0.3, 0, 0.7, 1)",
        },
        {
          translate: `${dx * 0.45}px ${Math.min(dy, 0) * 0.45 + dy * 0.2 - 40}px`,
          scale: size + (1 - size) * 0.6,
          rotate: "-14deg",
          offset: 0.5,
          easing: "cubic-bezier(0.3, 0, 0.3, 1)",
        },
        { translate: "0 0", scale: 1.1, rotate: "5deg", offset: 0.85 },
        { translate: "0 0", scale: 1, rotate: "0deg" },
      ],
      { duration: 760 },
    );
    const land = () => {
      spot.style.visibility = "";
      node.style.display = "none";
    };
    flight.onfinish = land;
    flight.oncancel = land;
    return () => flight.cancel();
  }, [stage]);

  if (stage === "waiting" || stage === "over" || !user) return null;
  return (
    <>
      <aside
        ref={card}
        aria-label="Find photos of you"
        inert={stage !== "asking"}
        className={cn(
          "nudge transition-opacity duration-200 fixed bottom-[calc(4.25rem+var(--safe-bottom))] right-3 z-[45] w-[min(22rem,calc(100vw-1.5rem))] rounded-panel bg-raised p-5 pt-4 text-ink shadow-[0_24px_60px_-8px_rgb(0_0_0/0.85)] md:bottom-5 md:right-5",
          stage === "drawer" && "opacity-0",
        )}
      >
        <div className="flex items-center gap-4">
          <div
            ref={face}
            className={cn(
              "size-20 shrink-0",
              stage === "drawer" && "invisible",
            )}
          >
            <Doodle mood={mood} className="size-20" />
          </div>
          <p
            aria-live="polite"
            className="lettering text-balance text-2xl leading-tight"
          >
            {stage !== "asking" ? "Yay!" : "I can't find you anywhere"}
          </p>
        </div>
        <div
          className={cn(
            "transition-opacity duration-200",
            stage !== "asking" && "opacity-0",
          )}
        >
          <p className="mt-3 text-pretty text-[15px] text-ink-2">
            Tom spent ages building this feature. Show me your face for 10
            seconds and I'll look for you in every album. You pick which ones go
            on your profile for everyone to see.
          </p>
          <div className="mt-4 flex gap-2">
            <Button
              variant="primary"
              onClick={yes}
              onPointerEnter={() => setMood("hi")}
              onPointerLeave={() => stage === "asking" && setMood("sad")}
            >
              Okay, find me
            </Button>
            <Button
              variant="ghost"
              // The words change, the name and the size don't.
              aria-label={NO}
              className="sm:min-w-40"
              onClick={refuse}
              onPointerEnter={(event) => {
                if (event.pointerType === "mouse")
                  setNo(RUDER[hovers.current++ % RUDER.length]);
              }}
              onPointerLeave={() => setNo(NO)}
            >
              {no}
            </Button>
          </div>
        </div>
      </aside>
      {Drawer ? (
        <Drawer
          open={stage === "drawer"}
          fresh
          onClose={() => setStage("over")}
          // "Is this you?" is waiting there.
          onApply={() => router.push(`/users/${user.handle || user.id}`)}
        />
      ) : null}
      <div
        ref={flyer}
        aria-hidden="true"
        className="pointer-events-none fixed z-[90] hidden"
      >
        <Doodle mood="happy" className="size-full" />
      </div>
    </>
  );
}
