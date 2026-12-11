<div align="center">

<img src="public/brand/wordmark.png" alt="Hack Club Photos" width="560">

**Every photo and video from every Hack Club event, in original quality, in one place.**

[photos.hackclub.com](https://photos.hackclub.com)

[![Next.js](https://img.shields.io/badge/Next.js-16-black?style=flat-square&logo=next.js)](https://nextjs.org/)
[![React](https://img.shields.io/badge/React-19-149eca?style=flat-square&logo=react&logoColor=white)](https://react.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5-3178c6?style=flat-square&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![PostgreSQL](https://img.shields.io/badge/PostgreSQL-Drizzle-336791?style=flat-square&logo=postgresql&logoColor=white)](https://orm.drizzle.team/)
[![Tailwind](https://img.shields.io/badge/Tailwind-4-38bdf8?style=flat-square&logo=tailwindcss&logoColor=white)](https://tailwindcss.com/)

</div>

---

## What it is

Hack Club Photos is a shared photo library for the Hack Club community. Instead of hunting for Google Photos links after an event, everyone uploads to one album and everything stays there, in the original quality.

## What it does

- **Photos** — a fast, justified gallery with date grouping, sorting, and Slack-style search (`from:`, `in:`, `has:location`, and more).
- **Albums and folders** — events are albums; related albums are grouped into folders. Albums you've joined come first, empty ones last.
- **Uploads** — drag and drop, retry on failure, duplicate detection, and HEIC support converted in the browser.
- **Map** — photos with GPS placed on a map, with clusters and photo markers.
- **People** — "Includes me" finds photos you appear in. Matches stay private until you confirm them yourself. Blur requests let you hide your face.
- **Sharing** — revocable share links with link previews.
- **Profiles** — your uploads, likes and photos you're in.
- **Developer API** — REST API with keys. See [`docs/API.md`](docs/API.md).
- **Admin** — manage albums, folders, users, reports, storage and audit logs.

## What it's built on

|                     |                                                                                                     |
| ------------------- | --------------------------------------------------------------------------------------------------- |
| **App**             | Next.js (App Router), React, TypeScript, Tailwind CSS                                               |
| **Database**        | PostgreSQL with Drizzle ORM                                                                         |
| **Storage**         | Any S3-compatible bucket (originals and generated thumbnails)                                       |
| **Images**          | One server pipeline with `sharp`: 320 px and 720 px thumbnails, 2048 px display size, blur previews |
| **Cache and locks** | Redis for rate limits, upload state and cron locks                                                  |
| **Auth**            | Hack Club OAuth                                                                                     |
| **Hosting**         | Vercel                                                                                              |
| **Maps**            | MapLibre GL                                                                                         |

## Run it locally

You need Node 24, [Bun](https://bun.sh), Postgres, an S3-compatible bucket, and Redis.

```bash
git clone https://github.com/hackclub/photos.git
cd photos
bun install
cp .env.example .env     # fill in your values
bun run db:migrate
bun run dev
```

Open [localhost:3000](http://localhost:3000).

## Scripts

| Command               | What it does                             |
| --------------------- | ---------------------------------------- |
| `bun run dev`         | Start the dev server                     |
| `bun run build`       | Production build                         |
| `bun run typecheck`   | Type-check the project                   |
| `bun run lint`        | Lint with Biome                          |
| `bun run db:generate` | Generate a migration from schema changes |
| `bun run db:migrate`  | Apply migrations                         |

## Deploying

The project deploys to Vercel from `master`. The production build applies database migrations first, and scheduled jobs are configured in `vercel.json`.

Production needs the variables listed in [`.env.example`](.env.example). `DATABASE_URL` should be the pooled connection and `MIGRATION_DATABASE_URL` the direct one. `REDIS_URL` is required: scheduled jobs use it for locks and stop without it.

## Branding

Original artwork lives in [`assets/brand`](assets/brand). Web-sized copies are in [`public/brand`](public/brand). Use the wordmark as the main logo and the icon only for small spaces.

## License

MIT. Made by [Hack Clubbers](https://hackclub.com).
