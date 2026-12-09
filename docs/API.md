# REST API

Base: `https://photos.hackclub.com/api/v1`. Create a key at `/developer`.
The unreleased mobile tRPC API (`/api/trpc/*`) is disabled and returns HTTP 410.
The web app and this REST API remain available.
Send `Authorization: Bearer YOUR_KEY`; keep keys server-side.
Albums use literal `events` paths and `eventId` fields; folders use `series` and `seriesId`.

## Quickstart

Replace the fake key, slug and UUID:

```sh
curl 'https://photos.hackclub.com/api/v1/events?limit=5' \
  -H 'Authorization: Bearer hcp_EXAMPLE_NOT_A_REAL_KEY'

curl 'https://photos.hackclub.com/api/v1/media?event=album-slug&limit=10' \
  -H 'Authorization: Bearer hcp_EXAMPLE_NOT_A_REAL_KEY'

curl 'https://photos.hackclub.com/api/v1/upload' \
  -H 'Authorization: Bearer hcp_EXAMPLE_NOT_A_REAL_KEY' \
  -F 'eventId=00000000-0000-4000-8000-000000000000' \
  -F 'file=@photo.jpg'
```

Lists return `{ data: [...], pagination: { page, limit } }`; details return `{ data: {...} }`.
Uploads return `{ success, media, tags }`.

## Endpoints

- `GET /events` — albums; `page`, `limit` (max 50), `search`.
- `GET /events/:slug` — album details and media links.
- `GET /series` — folders; `page`, `limit` (max 50).
- `GET /series/:slug` — folder details and albums.
- `GET /photos`, `/videos`, `/media` — media; `event` (album slug), `page`, `limit` (max 100).
- `POST /upload` — multipart `file`, `eventId` (album UUID); upload-enabled key and album upload permission required.
- `GET /download/:id` — public file redirect, no key; `type=media|event|series`, `variant=original|thumbnail`.
- `GET /view/:id` — same options; browser-session permissions, not API-key permissions.
- `POST /events` — admin key; JSON `name`, `slug`; optional `seriesId`.
- `PATCH /admin/media/:id` — admin key; JSON `caption`, `metadata`, `eventId`, `uploadedById`, `globalAdminOnlyDelete`.
- `DELETE /admin/media/:id` — admin key; permanently deletes media and files.
- `POST /admin/temp-url/:id` — admin key; JSON `type`, `variant`, `expiresIn` (seconds); returns signed `url`.

## Limits & errors

- Normal keys read public content. Global admin keys also read private/unlisted content; public download URLs still require public content.
- Lists default to `page=1&limit=20`; use positive integers.
- Per-key hourly thresholds: reads 5,000, uploads 1,000; admin keys 50,000 / 10,000. Both share one counter, not separate quotas.
- Upload requests require `Content-Length` and must fit in **4 MiB including multipart overhead**. Storage limits and album permissions apply to normal keys.
- JSON `error`: `400` invalid input; `401` invalid/missing/revoked/rate-limited key or insufficient key permissions; `403` forbidden; `404` not found; `500` server error.
- Uploads may also return `411` missing length, `413` too large, `422` unreadable image, `503` upload capacity unavailable.
- File redirects use per-IP hourly limits (download 100, view 200), return `429` when exceeded, and may return plain-text errors.
