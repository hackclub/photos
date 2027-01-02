import { type SQL, type SQLWrapper, sql } from "drizzle-orm";

/**
 * Photos these people are in, as a subquery. Faces we think we know count as
 * tags everywhere, unless the person turned that off.
 */
export function taggedMediaIds(people: string[] | SQLWrapper): SQL {
  const ids = Array.isArray(people)
    ? sql`(${sql.join(
        people.map((id) => sql`${id}::uuid`),
        sql`, `,
      )})`
    : sql`${people}`;
  return sql`(
    select media_id from media_mentions where user_id in ${ids}
    union
    select s.media_id from face_match_suggestions s
    where s.status = 'pending' and s.user_id in ${ids}
      and not exists (
        select 1 from face_privacy_preferences p
        where p.user_id = s.user_id and (p.hide_ai_suggestions or p.hide_mentions)
      )
  )`;
}
