"use client";

import { type FormEvent, useRef, useState } from "react";
import { scrolling } from "@/components/motion/flights";
import { Button } from "@/components/ui/kit";
import LoadingSpinner from "@/components/ui/loading-spinner";
import { cn } from "@/lib/cn";
import { APP_URL } from "@/lib/constants";

type Answer = {
  text: string;
  pictures: { id: string; src: string; ratio: number }[];
  ok: boolean;
  /** Counts up, so asking the same thing deals new cards. */
  turn: number;
};

type Row = {
  id?: string;
  thumbnailUrl?: string;
  bannerUrl?: string | null;
  width?: number;
  height?: number;
};

type Endpoint = {
  method: string;
  path: string;
  /** What to put behind the ? or in the body. */
  takes?: string;
  /** Fills the box when you tap it. */
  example?: string;
};

/** The real API: tap something and see what comes back. */
export function TryIt({
  secret,
  album,
  isAdmin,
}: {
  secret: string | null;
  album: string | null;
  isAdmin: boolean;
}) {
  const endpoints: Endpoint[] = [
    {
      method: "GET",
      path: "/photos",
      takes: "event, page, limit",
      example: "photos?limit=6",
    },
    {
      method: "GET",
      path: "/videos",
      takes: "event, page, limit",
      example: "videos?limit=6",
    },
    {
      method: "GET",
      path: "/media",
      takes: "event, page, limit",
      example: "media?limit=6",
    },
    {
      method: "GET",
      path: "/events",
      takes: "search, page, limit",
      example: "events?limit=6",
    },
    {
      method: "GET",
      path: "/events/:slug",
      example: album ? `events/${album}` : undefined,
    },
    {
      method: "GET",
      path: "/series",
      takes: "page, limit",
      example: "series?limit=6",
    },
    { method: "GET", path: "/series/:slug" },
    { method: "GET", path: "/download/:id", takes: "type, variant" },
    { method: "POST", path: "/upload", takes: "file, eventId" },
    ...(isAdmin
      ? [
          { method: "POST", path: "/events", takes: "name, slug, seriesId" },
          {
            method: "PATCH",
            path: "/admin/media/:id",
            takes: "caption, eventId, uploadedById",
          },
          { method: "DELETE", path: "/admin/media/:id" },
          {
            method: "POST",
            path: "/admin/temp-url/:id",
            takes: "type, variant, expiresIn",
          },
        ]
      : []),
  ];
  const [path, setPath] = useState("photos?limit=6");
  const box = useRef<HTMLDivElement>(null);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [answer, setAnswer] = useState<Answer | null>(null);

  const ask = async (what: string) => {
    if (!secret || busy) return;
    setBusy(true);
    try {
      const response = await fetch(`/api/v1/${what.replace(/^\/+/, "")}`, {
        headers: { Authorization: `Bearer ${secret}` },
      });
      const body = await response.json();
      const rows: Row[] = Array.isArray(body.data) ? body.data : [];
      setAnswer((last) => ({
        ok: response.ok,
        text: JSON.stringify(body, null, 2),
        turn: (last?.turn ?? 0) + 1,
        pictures: rows.slice(0, 8).flatMap((row) => {
          // Straight from the site, so looking here doesn't use up downloads.
          const src = row.thumbnailUrl
            ? `/media/${row.id}?variant=thumbnail`
            : row.bannerUrl
              ? `/assets/${what.includes("series") ? "series" : "event"}-banner/${row.id}`
              : null;
          return row.id && src
            ? [
                {
                  id: row.id,
                  src,
                  ratio: Math.min(
                    1.8,
                    Math.max(0.65, (row.width || 3) / (row.height || 2)),
                  ),
                },
              ]
            : [];
        }),
      }));
    } catch {
      setAnswer((last) => ({
        ok: false,
        text: "That didn't come back as anything we can show.",
        turn: (last?.turn ?? 0) + 1,
        pictures: [],
      }));
    } finally {
      setBusy(false);
    }
  };
  const curl = `curl '${APP_URL}/api/v1/${path}' \\\n  -H 'Authorization: Bearer ${secret ?? "YOUR_KEY"}'`;

  return (
    <section
      aria-label="Endpoints"
      className="grid gap-8 lg:grid-cols-[23rem_minmax(0,1fr)]"
    >
      <div>
        <ul className="-mx-3">
          {endpoints.map(({ method, path: route, takes, example }) => {
            const row = (
              <>
                <span className="w-14 shrink-0 text-ink-3">{method}</span>
                <span className="min-w-0">
                  <span className="block break-all text-ink">{route}</span>
                  {takes ? (
                    <span className="block text-[13px] text-ink-3">
                      {takes}
                    </span>
                  ) : null}
                </span>
              </>
            );
            const look = "flex w-full rounded-ctl px-3 py-2 text-left";
            return (
              <li key={`${method} ${route}`} className="font-mono text-sm">
                {example ? (
                  <button
                    type="button"
                    aria-pressed={path === example}
                    onClick={() => {
                      setPath(example);
                      void ask(example);
                      box.current?.scrollIntoView({
                        block: "nearest",
                        behavior: scrolling(),
                      });
                    }}
                    className={cn(
                      look,
                      "transition-colors hover:bg-raised",
                      path === example && "bg-raised",
                    )}
                  >
                    {row}
                  </button>
                ) : (
                  <div className={look}>{row}</div>
                )}
              </li>
            );
          })}
        </ul>
        <p className="mt-4 text-sm text-ink-2">
          Events are albums, series are folders. 5,000 requests an hour, uploads
          up to 4 MB.
        </p>
      </div>

      <div
        ref={box}
        className="min-w-0 scroll-mt-20 max-lg:order-first lg:sticky lg:top-20 lg:self-start"
      >
        <form
          onSubmit={(event: FormEvent) => {
            event.preventDefault();
            void ask(path);
          }}
          className="flex items-center gap-2 rounded-full bg-raised p-2 pl-5 font-mono text-sm"
        >
          <span className="shrink-0 text-ink-3">/api/v1/</span>
          <input
            aria-label="What to ask for"
            value={path}
            spellCheck={false}
            autoCapitalize="off"
            onChange={(event) => setPath(event.target.value)}
            className="-ml-2 h-10 min-w-0 flex-1 bg-transparent text-ink outline-none"
          />
          <Button
            type="submit"
            variant="primary"
            disabled={!secret || busy}
            className="font-sans"
          >
            Go
          </Button>
        </form>
        {secret ? null : (
          <p className="mt-2 px-5 text-sm text-ink-2">Needs a new key.</p>
        )}
        {busy && !answer ? <LoadingSpinner size="lg" className="mt-6" /> : null}
        {answer ? (
          <div className={busy ? "opacity-60" : undefined}>
            {answer.pictures.length ? (
              <div key={answer.turn} className="mt-5 flex flex-wrap gap-2">
                {answer.pictures.map((picture, i) => (
                  <img
                    key={picture.id}
                    src={picture.src}
                    alt=""
                    className="dealt h-28 rounded-md bg-raised object-cover sm:h-32"
                    style={{
                      aspectRatio: picture.ratio,
                      animationDelay: `${i * 55}ms`,
                    }}
                  />
                ))}
              </div>
            ) : null}
            <pre
              className={cn(
                "mt-4 max-h-80 overflow-auto rounded-panel bg-surface p-5 font-mono text-[13px] leading-relaxed",
                answer.ok ? "text-ink-2" : "text-danger",
              )}
            >
              {answer.text}
            </pre>
          </div>
        ) : null}
        <div className="relative mt-4">
          <pre className="overflow-x-auto rounded-panel bg-surface p-5 pr-24 max-sm:pr-5 max-sm:pt-14 font-mono text-[13px] leading-relaxed text-ink">
            {curl}
          </pre>
          <Button
            size="sm"
            className="absolute right-3 top-3"
            onClick={() => {
              void navigator.clipboard.writeText(curl).then(() => {
                setCopied(true);
                setTimeout(() => setCopied(false), 1500);
              });
            }}
          >
            {copied ? "Copied!" : "Copy"}
          </Button>
        </div>
      </div>
    </section>
  );
}
