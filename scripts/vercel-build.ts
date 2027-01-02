import { $ } from "bun";

const { VERCEL_ENV, MIGRATE_PREVIEW_DATABASE } = process.env;

if (
  VERCEL_ENV === "production" ||
  (VERCEL_ENV === "preview" && MIGRATE_PREVIEW_DATABASE === "true")
) {
  await $`bun run db:migrate`;
}
await $`bun run build`;
