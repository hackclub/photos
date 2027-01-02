# REST API

Base: `https://photos.hackclub.com/api/v1`. Make a key at [`/developer`](https://photos.hackclub.com/developer) and send it as `Authorization: Bearer YOUR_KEY`. Keep it on your server.

Albums are called `events` here, and folders are called `series`.

```sh
curl 'https://photos.hackclub.com/api/v1/media?event=outernet&type=photo&limit=10' \
  -H 'Authorization: Bearer hcp_EXAMPLE_NOT_A_REAL_KEY'

curl 'https://photos.hackclub.com/api/v1/media' \
  -H 'Authorization: Bearer hcp_EXAMPLE_NOT_A_REAL_KEY' \
  -F 'eventId=00000000-0000-4000-8000-000000000000' \
  -F 'file=@photo.jpg' \
  -F 'tags=hackathon,berlin'
```

## Endpoints

|        |                 | Takes                                                                                                                                 |
| ------ | --------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| `GET`  | `/media`        | `type` (`photo` or `video`), `event` (slug), `random`, `page`, `limit` (up to 100)                                                    |
| `GET`  | `/media/:id`    |                                                                                                                                       |
| `POST` | `/media`        | A form with `file`, and optionally `eventId`, `tags` and `metadata` (JSON). Without `eventId` it goes into the album you joined last. |
| `GET`  | `/events`       | `search`, `page`, `limit` (up to 50)                                                                                                  |
| `GET`  | `/events/:slug` |                                                                                                                                       |
| `GET`  | `/series`       | `page`, `limit` (up to 50)                                                                                                            |
| `GET`  | `/series/:slug` |                                                                                                                                       |

With an admin key:

|          |              | Takes                                                                     |
| -------- | ------------ | ------------------------------------------------------------------------- |
| `POST`   | `/events`    | `name`, `slug`, and optionally `seriesId` and the other album settings    |
| `POST`   | `/media`     | Also `uploadedById` and `globalAdminOnlyDelete`                           |
| `PATCH`  | `/media/:id` | `caption`, `metadata`, `eventId`, `uploadedById`, `globalAdminOnlyDelete` |
| `DELETE` | `/media/:id` | Deletes the photo and its files for good                                  |

## Answers

One thing is `{ "data": { … } }`. A list is `{ "data": [ … ], "pagination": { "page", "limit" } }`, and starts with `page=1&limit=20`.

Every photo and video has a `url` and a `thumbnailUrl`. They work without a key, so you can put them straight into an `<img>`.

Anything that goes wrong is `{ "error": "What happened" }` with a fitting status.

## Limits

- Normal keys read what's public. Admin keys read everything.
- Each key gets 5,000 reads and 1,000 uploads an hour. Admin keys get ten times that. Reads and uploads share one counter.
- Uploads can be 4 MB at most, form included. The website takes bigger ones.
