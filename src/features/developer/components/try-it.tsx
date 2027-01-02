"use client";

import { useRef, useState } from "react";
import { scrolling } from "@/components/motion/flights";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { endpointsFor } from "@/features/developer/endpoints";
import { useCopy } from "@/hooks/use-copy";
import { clamp } from "@/lib/clamp";
import { cn } from "@/lib/cn";
import { APP_URL } from "@/lib/constants";

type Row = {
  id: string;
  thumbnailUrl?: string | null;
  bannerUrl?: string | null;
  width?: number | null;
  height?: number | null;
};
type Answer = { ok: boolean; text: string; rows: Row[] };

async function ask(path: string, secret: string): Promise<Answer> {
  try {
    const response = await fetch(`/api/v1/${path.replace(/^\/+/, "")}`, {
      headers: { authorization: `Bearer ${secret}` },
    });
    const body = await response.json();
    const rows = Array.isArray(body.data) ? body.data : [];
    return { ok: response.ok, text: JSON.stringify(body, null, 2), rows };
  } catch {
    const text = "That didn't come back as anything we can show.";
    return { ok: false, text, rows: [] };
  }
}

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
  const [path, setPath] = useState("media?type=photo&limit=6");
  const [busy, setBusy] = useState(false);
  const [answer, setAnswer] = useState<Answer | null>(null);
  /** Counts up, so asking the same thing deals new cards. */
  const [turn, setTurn] = useState(0);
  const [copied, copy] = useCopy();
  const box = useRef<HTMLDivElement>(null);

  const go = async (what: string) => {
    if (!secret || busy) return;
    setBusy(true);
    setAnswer(await ask(what, secret));
    setTurn(turn + 1);
    setBusy(false);
  };
  const curl = `curl '${APP_URL}/api/v1/${path}' \\\n  -H 'Authorization: Bearer ${secret ?? "YOUR_KEY"}'`;
  const pictures = (answer?.rows ?? []).slice(0, 8).flatMap((row) => {
    // This site's own copies, whatever address the answer has in it.
    const from = row.thumbnailUrl ?? row.bannerUrl;
    const src = from?.replace(/^https?:\/\/[^/]+/, "");
    return src ? [{ ...row, src }] : [];
  });

  return (
    <section
      aria-label="Endpoints"
      className="grid gap-8 lg:grid-cols-[23rem_minmax(0,1fr)]"
    >
      <div>
        <ul className="-mx-3 font-mono text-sm">
          {endpointsFor(album, isAdmin).map((endpoint) => {
            const { method, path: route, takes, example } = endpoint;
            const Row = example ? "button" : "div";
            return (
              <li key={`${method} ${route}`}>
                <Row
                  {...(example && {
                    type: "button",
                    "aria-pressed": path === example,
                    onClick: () => {
                      setPath(example);
                      void go(example);
                      box.current?.scrollIntoView({
                        block: "nearest",
                        behavior: scrolling(),
                      });
                    },
                  })}
                  className={cn(
                    "flex w-full rounded-ctl px-3 py-2 text-left aria-pressed:bg-raised",
                    example && "transition-colors hover:bg-raised",
                  )}
                >
                  <span className="w-16 shrink-0 text-ink-3">{method}</span>
                  <span className="min-w-0">
                    <span className="block break-all text-ink">{route}</span>
                    <span className="block text-[13px] text-ink-3">
                      {takes}
                    </span>
                  </span>
                </Row>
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
          action={() => void go(path)}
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
        {busy && !answer ? <Spinner size="lg" className="mt-6" /> : null}
        {answer ? (
          <div className={cn(busy && "opacity-60")}>
            <div key={turn} className="mt-5 flex flex-wrap gap-2">
              {pictures.map(({ id, src, width, height }, i) => (
                <img
                  key={id}
                  src={src}
                  alt=""
                  className="dealt h-28 rounded-md bg-raised object-cover sm:h-32"
                  style={{
                    aspectRatio: clamp((width || 3) / (height || 2), 0.65, 1.8),
                    animationDelay: `${i * 55}ms`,
                  }}
                />
              ))}
            </div>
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
          <pre className="overflow-x-auto rounded-panel bg-surface p-5 pr-24 font-mono text-[13px] leading-relaxed text-ink max-sm:pr-5 max-sm:pt-14">
            {curl}
          </pre>
          <Button
            size="sm"
            className="absolute right-3 top-3"
            onClick={() => copy(curl)}
          >
            {copied ? "Copied!" : "Copy"}
          </Button>
        </div>
      </div>
    </section>
  );
}
