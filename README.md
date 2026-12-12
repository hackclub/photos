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

Hack Club Photos is the shared photo library for the Hack Club community. Instead of hunting for random Google Photos links after an event, everyone uploads to one album and everything stays there in original quality.

## Features

- **Gallery & Search:** Justified photo grid grouped by date with Slack-style search filters (`from:`, `in:`, `has:location`, etc.).
- **Albums & Folders:** Events live in albums, and related events are grouped into folders.
- **Uploads:** Drag-and-drop uploads with automatic retries, duplicate detection, and browser-side HEIC conversion.
- **Map:** Interactive map showing geotagged photos.
- **People & Privacy:** Find photos you're in via "Includes me" (matches stay private until you confirm them) or request face blurs.
- **Sharing & Profiles:** Revocable share links, plus user profiles showing your uploads, likes, and tagged photos.
- **API:** REST API with key auth. Check [`docs/API.md`](docs/API.md) for endpoints.

## Stack

- **Framework:** Next.js (App Router), React, TypeScript, Tailwind CSS
- **Database & Cache:** PostgreSQL (Drizzle ORM) & Redis
- **Storage & Media:** S3-compatible object storage + `sharp` for thumbnails
- **Maps & Auth:** MapLibre GL & Hack Club OAuth

## Local Setup

You'll need [Bun](https://bun.sh), PostgreSQL, Redis, and an S3-compatible bucket.

```bash
git clone [https://github.com/hackclub/photos.git](https://github.com/hackclub/photos.git)
cd photos
bun install
cp .env.example .env # fill in your env vars
bun run db:migrate
bun run dev

```

Check `package.json` for other scripts (`build`, `lint`, `typecheck`, `db:generate`).

## License

MIT — built by [Hack Clubbers](https://hackclub.com).
