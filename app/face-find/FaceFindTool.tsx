"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { Photo } from "@/components/photos/Photo";
import { Button } from "@/components/ui/kit";
import LoadingSpinner from "@/components/ui/LoadingSpinner";

type Result = {
  id: string;
  slug: string;
  eventName: string;
  filename: string;
  similarity: number;
  thumbnailUrl: string;
};

async function prepare(file: File) {
  if (!/^image\/hei[cf]/i.test(file.type) && !/\.(heic|heif)$/i.test(file.name))
    return file;
  const { decodeHeic } = await import("@/lib/media/heic-client");
  const blob = await decodeHeic(file);
  return new File([blob], file.name.replace(/\.(heic|heif)$/i, ".jpg"), {
    type: "image/jpeg",
    lastModified: file.lastModified,
  });
}

export function FaceFindTool() {
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [failures, setFailures] = useState<string[]>([]);
  const [results, setResults] = useState<Result[]>([]);
  const [searched, setSearched] = useState(false);

  async function search(list: FileList | null) {
    if (busy || !list?.length) return;
    setBusy(true);
    setError(null);
    setFailures([]);
    setResults([]);
    setSearched(false);
    try {
      const form = new FormData();
      for (const file of Array.from(list))
        form.append("images", await prepare(file));
      const response = await fetch("/api/face-find", {
        method: "POST",
        body: form,
      });
      const body = await response.json().catch(() => null);
      if (!response.ok)
        throw new Error(body?.error || "That didn't work. Try again?");
      setResults(body.photos ?? []);
      setFailures(body.failures ?? []);
      setSearched(true);
    } catch (failure) {
      setError(
        failure instanceof Error
          ? failure.message
          : "That didn't work. Try again?",
      );
    } finally {
      setBusy(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  }

  return (
    <main className="mx-auto w-full max-w-3xl px-4 py-5 sm:px-6">
      <div className="flex items-center justify-between gap-3">
        <h1 className="lettering text-2xl leading-tight text-ink">
          Find a person
        </h1>
        <Button
          variant="primary"
          size="sm"
          disabled={busy}
          onClick={() => inputRef.current?.click()}
        >
          {busy ? <LoadingSpinner size="sm" label="Searching…" /> : "Find"}
        </Button>
        <input
          ref={inputRef}
          type="file"
          accept="image/*"
          multiple
          hidden
          aria-label="Choose photos of the person"
          onChange={(event) => void search(event.target.files)}
        />
      </div>
      <p className="mt-1 text-sm text-ink-3">
        Upload one or more photos. It uses the clearest face in each.
      </p>

      {error ? (
        <p role="alert" className="mt-4 text-sm text-danger">
          {error}
        </p>
      ) : null}
      {failures.length ? (
        <p className="mt-4 text-sm leading-6 text-ink-2">
          {failures.map((failure) => (
            <span key={failure} className="block">
              {failure}
            </span>
          ))}
        </p>
      ) : null}

      {results.length ? (
        <>
          <p className="mt-5 text-sm text-ink-2">{results.length} matches</p>
          <ul className="mt-3 grid grid-cols-3 gap-2 sm:grid-cols-4">
            {results.map((result) => (
              <li key={result.id} className="min-w-0">
                <Link href={`/events/${result.slug}?photo=${result.id}`}>
                  <Photo
                    src={result.thumbnailUrl}
                    alt={result.filename}
                    className="aspect-square w-full overflow-hidden rounded-ctl bg-surface"
                  />
                  <span className="mt-1 block truncate text-xs text-ink">
                    {result.filename}
                  </span>
                  <span className="block truncate text-[13px] text-ink-2">
                    {result.eventName} · {Math.round(result.similarity * 100)}%
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </>
      ) : searched && !busy ? (
        <p className="mt-8 text-sm text-ink-2">Didn't find them.</p>
      ) : null}
    </main>
  );
}
