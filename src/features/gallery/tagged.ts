import { type SQL, sql } from "drizzle-orm";

/**
 * Media a person is tagged in: confirmed mentions plus pending face
 * suggestions. Suggestions count as tags everywhere (search, profile,
 * "tagged" scopes); confirming one only makes it permanent. People who hide
 * AI suggestions or mentions are left out of the suggestion half.
 * Returns a parenthesised subquery selecting `media_id`.
 */
export function taggedMediaIds(userIds: string[]): SQL {
  const ids = sql.join(
    userIds.map((id) => sql`${id}::uuid`),
    sql`, `,
  );
  return sql`(
    select media_id from media_mentions where user_id in (${ids})
    union
    select s.media_id from face_match_suggestions s
    where s.status = 'pending' and s.user_id in (${ids})
      and not exists (
        select 1 from face_privacy_preferences p
        where p.user_id = s.user_id and (p.hide_ai_suggestions or p.hide_mentions)
      )
  )`;
}
