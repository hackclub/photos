// Local dev seed: users, series, events, media (real photos in S3), likes, comments, tags.
// Usage: bun run db:seed
import { randomUUID } from "node:crypto";
import {
  CreateBucketCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import postgres from "postgres";
import sharp from "sharp";

if (!/@(localhost|127\.0\.0\.1)[:/]/.test(process.env.DATABASE_URL ?? "")) {
  throw new Error("This only fills databases on your own computer.");
}
const sql = postgres(process.env.DATABASE_URL, { max: 4, infer: true });
const bucket = process.env.S3_BUCKET_NAME;
const s3 = new S3Client({
  endpoint: process.env.S3_ENDPOINT,
  region: process.env.S3_REGION,
  forcePathStyle: true,
  credentials: {
    accessKeyId: process.env.S3_ACCESS_KEY_ID,
    secretAccessKey: process.env.S3_SECRET_ACCESS_KEY,
  },
  requestChecksumCalculation: "WHEN_REQUIRED",
  responseChecksumValidation: "WHEN_REQUIRED",
});

const put = (Key, Body, ContentType) =>
  s3.send(new PutObjectCommand({ Bucket: bucket, Key, Body, ContentType }));

try {
  await s3.send(new CreateBucketCommand({ Bucket: bucket }));
} catch {}

const existing = await sql`select count(*)::int as n from media`;
if (existing[0].n > 0 && !process.argv.includes("--force")) {
  console.log(
    `DB already has ${existing[0].n} media; skipping (use --force to reseed).`,
  );
  process.exit(0);
}
if (process.argv.includes("--force")) {
  await sql`truncate table users cascade`;
  await sql`truncate table tags cascade`;
}

// ---------- users ----------
const userDefs = [
  ["dev-admin", "Dev Admin", "devadmin", "dev@example.com", true],
  ["dev-maya", "Maya Chen", "maya", "maya@example.com", false],
  ["dev-omar", "Omar Haddad", "omar", "omar@example.com", false],
  ["dev-lena", "Lena Fischer", "lena", "lena@example.com", false],
  ["dev-sam", "Sam Okafor", "sam", "sam@example.com", false],
  ["dev-priya", "Priya Nair", "priya", "priya@example.com", false],
];
const users = [];
for (const [hcid, name, handle, email, admin] of userDefs) {
  const [u] = await sql`
    insert into users (hackclub_id, email, name, preferred_name, handle, slack_id, verification_status, is_global_admin, bio)
    values (${hcid}, ${email}, ${name}, ${name}, ${handle}, ${`U${handle.toUpperCase().slice(0, 8)}`}, 'verified', ${admin}, ${`Hi, I'm ${name} - I take photos at Hack Club events.`})
    returning id, name, handle, email, hackclub_id, is_global_admin, slack_id`;
  users.push(u);
}

// ---------- tags ----------
const tagNames = [
  "hacking",
  "friends",
  "stage",
  "food",
  "outdoors",
  "demo",
  "night",
  "team",
];
const tags = [];
for (const [i, name] of tagNames.entries()) {
  const [t] =
    await sql`insert into tags (name, color) values (${name}, ${["blue", "red", "green", "yellow", "purple"][i % 5]}) returning id`;
  tags.push(t.id);
}

// ---------- series / events ----------
const seriesDefs = [
  [
    "Hackathons",
    "hackathons",
    "Flagship Hack Club hackathons around the world.",
  ],
  ["Hack Club Meetups", "meetups", "Local clubs getting together to ship."],
  [
    "Summer of Making",
    "summer-of-making",
    "A summer of building and shipping.",
  ],
];
const series = [];
for (const [name, slug, description] of seriesDefs) {
  const [s] =
    await sql`insert into series (name, slug, description, visibility, created_by_id) values (${name}, ${slug}, ${description}, 'public', ${users[0].id}) returning id`;
  series.push(s.id);
  await sql`insert into series_admins (series_id, user_id) values (${s.id}, ${users[1].id})`;
}

const eventDefs = [
  [
    "Hackoween 2025",
    "hackoween-2025",
    0,
    "2025-10-31",
    "Shelburne, VT",
    "Shelburne",
    "US",
    44.38,
    -73.23,
    "public",
    16,
  ],
  [
    "Outernet",
    "outernet",
    0,
    "2025-06-20",
    "Cabot, VT",
    "Cabot",
    "US",
    44.4,
    -72.31,
    "public",
    16,
  ],
  [
    "Hack Club HQ Open House",
    "hq-open-house",
    1,
    "2025-03-14",
    "Shelburne, VT",
    "Shelburne",
    "US",
    44.38,
    -73.23,
    "public",
    12,
  ],
  [
    "London Meetup",
    "london-meetup",
    1,
    "2025-08-09",
    "London, UK",
    "London",
    "GB",
    51.5074,
    -0.1278,
    "public",
    12,
  ],
  [
    "Berlin Hack Night",
    "berlin-hack-night",
    1,
    "2025-09-12",
    "Berlin, Germany",
    "Berlin",
    "DE",
    52.52,
    13.405,
    "public",
    12,
  ],
  [
    "Tokyo Hackathon",
    "tokyo-hackathon",
    0,
    "2025-11-22",
    "Tokyo, Japan",
    "Tokyo",
    "JP",
    35.6762,
    139.6503,
    "public",
    16,
  ],
  [
    "Summer of Making Kickoff",
    "som-kickoff",
    2,
    "2025-06-01",
    "San Francisco, CA",
    "San Francisco",
    "US",
    37.7749,
    -122.4194,
    "public",
    12,
  ],
  [
    "Members-only Retreat",
    "members-retreat",
    null,
    "2025-12-02",
    "Lisbon, Portugal",
    "Lisbon",
    "PT",
    38.7223,
    -9.1393,
    "auth_required",
    10,
  ],
];
const events = [];
for (const [
  name,
  slug,
  si,
  date,
  location,
  city,
  country,
  lat,
  lng,
  vis,
] of eventDefs) {
  const [e] = await sql`
    insert into events (name, slug, description, series_id, visibility, event_date, location, location_city, location_country, latitude, longitude, created_by_id)
    values (${name}, ${slug}, ${`Photos from ${name}.`}, ${si === null ? null : series[si]}, ${vis}, ${date}, ${location}, ${city}, ${country}, ${lat}, ${lng}, ${users[0].id})
    returning id, slug`;
  events.push({
    ...e,
    lat,
    lng,
    count: eventDefs.find((d) => d[1] === slug)[10],
    date,
  });
  for (const u of users)
    await sql`insert into event_participants (event_id, user_id) values (${e.id}, ${u.id})`;
  await sql`insert into event_admins (event_id, user_id) values (${e.id}, ${users[1].id})`;
}

// ---------- photos ----------
const sizes = [
  [1600, 1067],
  [1600, 1067],
  [1067, 1600],
  [1600, 900],
  [1200, 1200],
  [1600, 1067],
  [1500, 1000],
];
let picId = 10;
async function fetchPhoto(w, h) {
  for (let attempt = 0; attempt < 3; attempt++) {
    const id = picId++;
    try {
      const res = await fetch(`https://picsum.photos/id/${id}/${w}/${h}`, {
        redirect: "follow",
        signal: AbortSignal.timeout(20000),
      });
      if (res.ok) return Buffer.from(await res.arrayBuffer());
    } catch {}
  }
  // offline fallback: generated gradient
  const hue = Math.floor(Math.random() * 360);
  return sharp({
    create: {
      width: w,
      height: h,
      channels: 3,
      background: `hsl(${hue},60%,50%)`,
    },
  })
    .jpeg()
    .toBuffer();
}

const captions = [
  "Golden hour vibes",
  "Build mode: on",
  "The whole crew",
  "Demo time!",
  "Best snack table ever",
  "Late night debugging",
  "Shipping day",
  "Views for days",
  null,
  null,
  null,
];
const mediaRows = [];
let total = 0;
for (const ev of events) {
  const baseDate = new Date(`${ev.date}T10:00:00Z`);
  const jobs = Array.from({ length: ev.count }, (_, i) => i);
  // 4 at a time
  for (let i = 0; i < jobs.length; i += 4) {
    await Promise.all(
      jobs.slice(i, i + 4).map(async (n) => {
        const [w, h] = sizes[(n + total) % sizes.length];
        const buf = await fetchPhoto(w, h);
        const meta = await sharp(buf).metadata();
        const thumb = await sharp(buf)
          .rotate()
          .resize(400, 400, { fit: "cover", position: "attention" })
          .jpeg({ quality: 76 })
          .toBuffer();
        const id = randomUUID();
        const uploader = users[(n + 1) % users.length];
        const takenAt = new Date(baseDate.getTime() + n * 7 * 60_000);
        const key = `media/${id}/original.jpg`;
        const thumbKey = `media/${id}/thumbnail.jpg`;
        await Promise.all([
          put(key, buf, "image/jpeg"),
          put(thumbKey, thumb, "image/jpeg"),
        ]);
        const lat = ev.lat + (Math.random() - 0.5) * 0.02;
        const lng = ev.lng + (Math.random() - 0.5) * 0.02;
        mediaRows.push({
          id,
          eventId: ev.id,
          uploaderId: uploader.id,
          key,
          thumbKey,
          w: meta.width,
          h: meta.height,
          size: buf.length,
          takenAt,
          lat,
          lng,
          caption: captions[(n + total) % captions.length],
          n,
        });
      }),
    );
  }
  total += ev.count;
  console.log(`  ${ev.slug}: ${ev.count} photos uploaded`);
}

for (const m of mediaRows) {
  await sql`
    insert into media (id, event_id, uploaded_by_id, s3_key, s3_url, thumbnail_s3_key, filename, mime_type, file_size, width, height, latitude, longitude, taken_at, uploaded_at, caption, exif_data)
    values (${m.id}, ${m.eventId}, ${m.uploaderId}, ${m.key}, ${m.key}, ${m.thumbKey}, ${`IMG_${1000 + m.n}.jpg`}, 'image/jpeg', ${m.size}, ${m.w}, ${m.h}, ${m.lat}, ${m.lng}, ${m.takenAt}, ${m.takenAt}, ${m.caption}, ${sql.json({ make: "Canon", model: "EOS R6", width: m.w, height: m.h, dateTimeOriginal: m.takenAt.toISOString(), gpsLatitude: m.lat, gpsLongitude: m.lng })})`;
}

// ---------- likes / comments / tags / mentions ----------
const rnd = (n) => Math.floor(Math.random() * n);
for (const m of mediaRows) {
  const likers = users.filter(() => Math.random() < 0.4);
  for (const u of likers)
    await sql`insert into media_likes (media_id, user_id) values (${m.id}, ${u.id})`;
  if (Math.random() < 0.35) {
    const [c] =
      await sql`insert into media_comments (media_id, user_id, content) values (${m.id}, ${users[rnd(users.length)].id}, ${["Amazing shot!", "Love this one", "This was such a good day", "Can't believe how well this turned out"][rnd(4)]}) returning id`;
    if (Math.random() < 0.5)
      await sql`insert into media_comments (media_id, user_id, parent_comment_id, content) values (${m.id}, ${users[rnd(users.length)].id}, ${c.id}, 'Agreed!')`;
  }
  for (const t of tags.filter(() => Math.random() < 0.2))
    await sql`insert into media_tags (media_id, tag_id) values (${m.id}, ${t}) on conflict do nothing`;
  if (Math.random() < 0.25)
    await sql`insert into media_mentions (media_id, user_id) values (${m.id}, ${users[rnd(users.length)].id}) on conflict do nothing`;
}

console.log(
  `Seeded ${users.length} users, ${events.length} events, ${mediaRows.length} photos.`,
);
console.log("Admin user id:", users[0].id);
await sql.end();
