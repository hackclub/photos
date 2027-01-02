import { type AnyPgColumn, timestamp, uuid } from "drizzle-orm/pg-core";

type Target = () => AnyPgColumn;

export const id = () => uuid("id").primaryKey().defaultRandom();

export const now = (name: string) => timestamp(name).notNull().defaultNow();

export const timestamps = () => ({
  createdAt: now("created_at"),
  updatedAt: now("updated_at"),
});

/** Goes away together with what it points at. */
export const belongsTo = (name: string, target: Target) =>
  uuid(name).notNull().references(target, { onDelete: "cascade" });

/** Stays behind, empty, when what it points at goes away. */
export const pointsTo = (name: string, target: Target) =>
  uuid(name).references(target, { onDelete: "set null" });
