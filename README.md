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

Shared photo library for Hack Club events. Instead of chasing down random Google Photos links after a hackathon, everyone uploads to one album and keeps the original files.

## What's in here

* Photo gallery with date grouping and search filters like `from:`, `in:`, and `has:location`
* Albums for events, grouped into folders
* Drag-and-drop uploads with retries, duplicate checks, and in-browser HEIC conversion
* Map view for geotagged photos
* "Includes me" face matching (private until you confirm it) and blur requests
* Shareable links, user profiles, and an API ([`docs/API.md`](docs/API.md))

## Stack

Next.js, React, TypeScript, Tailwind CSS, PostgreSQL (Drizzle), Redis, S3-compatible storage, `sharp`, MapLibre GL, and Hack Club OAuth.

## Running it locally

You need Bun, Postgres, Redis, and an S3-compatible bucket.

```bash
git clone [https://github.com/hackclub/photos.git](https://github.com/hackclub/photos.git)
cd photos
bun install
cp .env.example .env
bun run db:migrate
bun run dev

```

## License

MIT. Made by [Hack Clubbers](https://hackclub.com).
