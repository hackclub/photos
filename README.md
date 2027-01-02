<div align="center">
  <br />
  <img src="public/brand/wordmark.png" alt="Hack Club Photos" width="520" />
  <br />
  <br />

  <p>Photo and video archive for Hack Club events.</p>

  <p>
    <a href="https://nextjs.org/"><img src="https://img.shields.io/badge/Next.js-16-17171d?style=for-the-badge&logo=next.js&logoColor=white" alt="Next.js 16" /></a>
    <a href="https://react.dev/"><img src="https://img.shields.io/badge/React-19-17171d?style=for-the-badge&logo=react&logoColor=61dafb" alt="React 19" /></a>
    <a href="https://www.typescriptlang.org/"><img src="https://img.shields.io/badge/TypeScript-7-17171d?style=for-the-badge&logo=typescript&logoColor=3178c6" alt="TypeScript" /></a>
    <a href="https://orm.drizzle.team/"><img src="https://img.shields.io/badge/Postgres-Drizzle-17171d?style=for-the-badge&logo=postgresql&logoColor=699eca" alt="PostgreSQL and Drizzle" /></a>
    <a href="https://vercel.com/"><img src="https://img.shields.io/badge/Vercel-17171d?style=for-the-badge&logo=vercel&logoColor=white" alt="Vercel" /></a>
    <a href="https://github.com/hackclub/photos/stargazers"><img src="https://img.shields.io/github/stars/hackclub/photos?style=for-the-badge&logo=github&color=ec3750&labelColor=17171d" alt="GitHub Stars" /></a>
    <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-ec3750?style=for-the-badge&labelColor=17171d" alt="MIT License" /></a>
  </p>

  <p>
    <a href="#why">Why</a> ·
    <a href="#whats-in-here">What's in here</a> ·
    <a href="#stack">Stack</a> ·
    <a href="#running-locally">Running locally</a> ·
    <a href="#contact">Contact</a>
  </p>
  <br />
</div>

---

## Why

When one uploads photos to a shared Google Photos album, the photos never belonged to the person who made said album. They belong to the uploader's account and still count to their Google storage, even if the organizer has terabytes left, or the unlimited plan even. Later on, when one runs out of Drive space and deletes their photos thinking they're safe in the event album, they just get deleted for everyone. This happens a ton of times, and is really upsetting, photos are memories that are essential to back up.

Google also shut down the Google Photos API, and Google Takeout dont export other people's photos from an album you created. You can't properly credit photographers or let them manage and delete their own uploads when downloading photos and just putting it on a stie, and running moderation is um, not thought of.

Hack Club Photos exists to be sum Hack Club hosts and controls. Events don't have to use it if they'd rather use something else, it's as a central place for original-quality photos and videos. I myself love Google Photos, i see why people love it, but i also know why using it is not amazing!

### Why not Immich?

Immich has the same core problem as Google Photos: everything still belongs to the individual uploader's account instead of one shared community library. That makes sense for a personal or family server, not for Hack Club. On top of that, it's built around local disk instead of native S3, and doesn't have scoped event/folder admins, org-wide opt-in face matching, privacy blur requests, audit logs, it is and never was intended to be used in the way Hack Club would want to use it, and that is okay, it it great, just not for everything. Forking Immich to hack all of that in would be way more pain than just building this, heck think of having to also make it work with the mobile app.

---

## What's in here

<table>
  <tr>
    <td width="50%" valign="top">
      <h3>Events and folders</h3>
      <p>Photos and videos go into event albums. Albums can belong to a folder when they're part of the same event series, like Scrapyard or other multi-city hackathons.</p>
    </td>
    <td width="50%" valign="top">
      <h3>Uploads and browsing</h3>
      <p>Browser batch uploads, original files, formats like HEIC, EXIF data, are all handeld. Browsing includes a google-like gallery and Lightbox, search, shareable links, and a MapLibre map for geotagged photos.</p>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <h3>Face matching and privacy blurs</h3>
      <p>If you enroll in face matching, it suggests photos that are probably you and builds an index of pics you're in, which you can keep private or make public. You can also scan your face to request blurs on photos you appear in.</p>
    </td>
    <td width="50%" valign="top">
      <h3>Data export</h3>
      <p>You can on your own export all your data, it gives you a <code>.zip</code> download.</p>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <h3>Slack and API</h3>
      <p>Integrates with Slack and has an API if you want to pull albums or media into other Hack Club tools.</p>
    </td>
    <td width="50%" valign="top">
      <h3>Admin and moderation</h3>
      <p>Global admins plus admins scoped to specific events or folders. Handles album and photo moderation, storage management, onboarding, and audit log.</p>
    </td>
  </tr>
</table>

---

## Stack

Built with Next.js and hosted on Vercel.

| Part            | Tech                                                           |
| --------------- | -------------------------------------------------------------- |
| App & UI        | Next.js 16, React 19, TypeScript, Tailwind CSS 4, Tabler Icons |
| Hosting         | Vercel                                                         |
| Database        | PostgreSQL, Drizzle ORM                                        |
| Storage & media | S3-compatible storage, `sharp`                                 |
| Maps & auth     | MapLibre GL, Hack Club OAuth, Slack                            |

---

## Running locally

You need [Bun](https://bun.sh) and Docker.

```bash
git clone https://github.com/hackclub/photos.git
cd photos
bun install
cp .env.example .env
docker compose up -d
bun run db:migrate
bun run db:seed
bun run dev
```

That's Postgres, an S3 stand-in and some photos to look at. Signing in makes you an admin right away, without Hack Club or Slack keys. Fill those in when you work on them.

|                       |                                                                                                                         |
| --------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| `bun run check`       | Lint, types and tests, like CI                                                                                          |
| `bun run test:db`     | Permission, paging and merging tests. Needs `TEST_DATABASE_URL`; they make a database of their own and delete it again. |
| `bun run db:generate` | A migration, after you changed the schema                                                                               |

---

## Finding your way around

```
src/app          Routes, and nothing but routes. (site) has the top bar, (bare) doesn't.
src/features     One folder per thing people do: gallery, lightbox, uploads, map, faces, …
                 Each has its components, queries (reads) and actions (writes).
src/components   Shared building blocks: ui, layout and motion
src/server       Database, sign-in, permissions, storage, jobs. Never sent to browsers.
src/lib          Small helpers that work everywhere
src/styles       Animations and everything Tailwind is no good at
```

- **Reading:** pages call a query directly. Components use `useQuery("name", input)`, which goes through `/api/query/[name]` and is typed from end to end.
- **Writing:** `userAction` and `adminAction` check who you are, parse the input, and turn every error into `{ success: false, error }`. Components use `useAction`.
- **Permissions:** they're all in `src/server/auth/permissions.ts`, once as a function and once as a filter for queries. The tests make sure that both agree.

The REST API is described in [docs/API.md](docs/API.md).

---

## Contact

If you have a bigger request, found a bug, or just want to talk about the repo, DM me on the Hack Club Slack. I'm **Deployor / Tom**. I usually reply pretty fast, just check my Slack status first in case I'm asleep or taking a break.

Issues and PRs are open too.

---

<div align="center">
  <br />
  <sub>MIT License · Built &amp; maintained with &hearts; by <a href="https://github.com/deployor">Deployor</a> (and <a href="https://hackclub.com">Hack Clubbers</a>)</sub>
  <br />
</div>
