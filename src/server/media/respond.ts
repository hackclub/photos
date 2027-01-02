import type { GetObjectCommandOutput } from "@aws-sdk/client-s3";
import type { NextRequest } from "next/server";
import { ensure } from "@/server/errors";
import { getObject } from "./storage";

/** Redirects to a signed URL, without telling storage where from. */
export const redirectToStorage = (url: string, cacheControl?: string) =>
  new Response(null, {
    status: 307,
    headers: {
      Location: url,
      "Cache-Control": cacheControl ?? "private, no-store",
      "CDN-Cache-Control": cacheControl ?? "no-store",
      "Referrer-Policy": "no-referrer",
    },
  });

const wasNotModified = (error: unknown) =>
  (error as { $metadata?: { httpStatusCode?: number } })?.$metadata
    ?.httpStatusCode === 304;

/** Passes a stored file on, with ranges and conditional requests. */
export async function proxyFromStorage(
  request: NextRequest,
  key: string,
  headers: Record<string, string>,
) {
  const range = request.headers.get("range") ?? undefined;
  ensure(
    !range || /^bytes=\d*-\d*(,\d*-\d*)*$/.test(range),
    "Invalid range",
    416,
  );
  const since = request.headers.get("if-modified-since");
  let file: GetObjectCommandOutput;
  try {
    file = await getObject(key, {
      Range: range,
      IfNoneMatch: request.headers.get("if-none-match") ?? undefined,
      IfModifiedSince: since ? new Date(since) : undefined,
      signal: request.signal,
    });
  } catch (error) {
    if (!wasNotModified(error)) throw error;
    return new Response(null, { status: 304, headers });
  }
  const fromStorage = {
    "Content-Length": file.ContentLength?.toString(),
    "Content-Range": file.ContentRange,
    "Accept-Ranges": file.AcceptRanges,
    "Last-Modified": file.LastModified?.toUTCString(),
    ETag: file.ETag,
  };
  return new Response(file.Body as ReadableStream, {
    status: file.ContentRange ? 206 : 200,
    headers: {
      ...Object.fromEntries(
        Object.entries(fromStorage).filter(([, value]) => value),
      ),
      "X-Content-Type-Options": "nosniff",
      // Whoever uploaded it picked the type, so it never gets to run scripts.
      "Content-Security-Policy": "sandbox",
      ...headers,
    },
  });
}
