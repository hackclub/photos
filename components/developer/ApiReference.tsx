import { APP_URL } from "@/lib/constants";

const endpoints = [
  ["GET", "/events", "List albums; page, limit (max 50), search."],
  ["GET", "/events/:slug", "Album details and media links."],
  ["GET", "/series", "List folders; page, limit (max 50)."],
  ["GET", "/series/:slug", "Folder details and its albums."],
  ["GET", "/photos", "List photos; event (slug), page, limit (max 100)."],
  ["GET", "/videos", "List videos; event (slug), page, limit (max 100)."],
  [
    "GET",
    "/media",
    "List photos and videos; event (slug), page, limit (max 100).",
  ],
  [
    "POST",
    "/upload",
    "Multipart file + eventId (album UUID); upload permission required.",
  ],
  [
    "GET",
    "/download/:id",
    "Public file redirect; no key. type: media, event or series; variant: original or thumbnail.",
  ],
  [
    "GET",
    "/view/:id",
    "File redirect using browser-session permissions, not API-key permissions. Same query options as download.",
  ],
  [
    "POST",
    "/events",
    "Admin key: create an album with JSON name and slug; optional seriesId.",
  ],
  [
    "PATCH",
    "/admin/media/:id",
    "Admin key: JSON caption, metadata, eventId, uploadedById or globalAdminOnlyDelete.",
  ],
  [
    "DELETE",
    "/admin/media/:id",
    "Admin key: permanently delete media and its files.",
  ],
  [
    "POST",
    "/admin/temp-url/:id",
    "Admin key: signed URL; JSON type, variant, expiresIn (seconds).",
  ],
] as const;

const examples = [
  [
    "List albums",
    `curl '${APP_URL}/api/v1/events?limit=5' \\\n  -H 'Authorization: Bearer hcp_EXAMPLE_NOT_A_REAL_KEY'`,
  ],
  [
    "Get an album’s media",
    `curl '${APP_URL}/api/v1/media?event=album-slug&limit=10' \\\n  -H 'Authorization: Bearer hcp_EXAMPLE_NOT_A_REAL_KEY'`,
  ],
  [
    "Upload a small photo",
    `curl '${APP_URL}/api/v1/upload' \\\n  -H 'Authorization: Bearer hcp_EXAMPLE_NOT_A_REAL_KEY' \\\n  -F 'eventId=00000000-0000-4000-8000-000000000000' \\\n  -F 'file=@photo.jpg'`,
  ],
];

export default function ApiReference() {
  return (
    <div className="space-y-6">
      <section aria-labelledby="quickstart-title">
        <h2 id="quickstart-title" className="text-base font-semibold text-ink">
          Quickstart
        </h2>
        <p className="mt-1 text-sm text-ink-2">
          Replace the fake key, album slug and album UUID below. Albums use{" "}
          <code>events</code> in the API; folders use <code>series</code>.
        </p>
        <div className="mt-4 space-y-4">
          {examples.map(([title, command]) => (
            <div key={title}>
              <h3 className="mb-2 text-sm font-medium text-ink">{title}</h3>
              <pre className="whitespace-pre-wrap break-all rounded-ctl bg-raised p-4 text-xs leading-relaxed text-ink">
                <code>{command}</code>
              </pre>
            </div>
          ))}
        </div>
        <p className="mt-3 text-xs leading-relaxed text-ink-2">
          Lists return{" "}
          <code>{"{ data: [...], pagination: { page, limit } }"}</code>; details
          return <code>{"{ data: {...} }"}</code>. Uploads return{" "}
          <code>{"{ success, media, tags }"}</code>.
        </p>
      </section>
      <section aria-labelledby="reference-title">
        <h2 id="reference-title" className="text-base font-semibold text-ink">
          Endpoint reference
        </h2>
        <p className="mt-1 text-sm text-ink-2">
          Base path: <code>/api/v1</code>. Bearer key required unless noted.
        </p>
        <details className="mt-4 border-y border-line">
          <summary className="cursor-pointer py-3 text-sm font-medium text-ink">
            All 14 endpoints
          </summary>
          <dl className="divide-y divide-line">
            {endpoints.map(([method, path, description]) => (
              <div key={`${method} ${path}`} className="py-3">
                <dt className="flex flex-wrap items-baseline gap-2 font-mono text-xs text-ink">
                  <span className="w-14 shrink-0 text-ink-2">{method}</span>
                  <code className="break-all">{path}</code>
                </dt>
                <dd className="mt-1 text-sm text-ink-2 sm:ml-16">
                  {description}
                </dd>
              </div>
            ))}
          </dl>
        </details>
      </section>
      <section aria-labelledby="limits-title">
        <h2 id="limits-title" className="text-base font-semibold text-ink">
          Limits & errors
        </h2>
        <ul className="mt-3 space-y-2 text-sm leading-relaxed text-ink-2">
          <li>
            Read keys see public content. Global admin keys also see private and
            unlisted content; public download links still require public
            content.
          </li>
          <li>
            Per-key hourly thresholds: 5,000 for reads, 1,000 for uploads; admin
            keys: 50,000 / 10,000. Reads and uploads share a counter, not
            separate quotas.
          </li>
          <li>
            Lists default to page 1, limit 20. Use positive integers. Upload
            requests need Content-Length and must fit within 4 MiB, including
            multipart overhead; album permissions and storage limits apply.
          </li>
          <li>
            <code>401</code> missing, invalid, revoked, rate-limited or
            insufficient key permissions; <code>403</code> forbidden;{" "}
            <code>404</code> not found; <code>400</code> invalid input. Uploads
            may return <code>411</code>, <code>413</code>, <code>422</code> or{" "}
            <code>503</code>; <code>500</code> is a server error.
          </li>
          <li>
            File redirects use per-IP hourly limits: download 100, view 200;
            exceeding them returns <code>429</code>. These routes can return
            plain-text errors; other routes return JSON with <code>error</code>.
          </li>
        </ul>
      </section>
    </div>
  );
}
