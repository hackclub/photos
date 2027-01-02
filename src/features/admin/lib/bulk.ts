import { findPlaces, type Place } from "@/features/map/lib/places";
import { query } from "@/lib/query";
import { parseSlackIds } from "@/lib/slack-id";
import { slugify } from "@/lib/slug";
import type { PublicUser } from "@/lib/user-display";
import type { Visibility } from "../../albums/input";
import { parseTable } from "./csv";

/** One album that's about to be made. */
export type BulkRow = {
  id: string;
  name: string;
  slug: string;
  description: string;
  /** YYYY-MM-DD */
  eventDate: string;
  place: Pick<Place, "name" | "city" | "country"> & {
    lat: number | null;
    lng: number | null;
  };
  admins: PublicUser[];
  /** People who don't have an account yet. */
  pendingSlackIds: string[];
  visibility: Visibility;
  allowPublicSharing: boolean;
};

const NOWHERE = { name: "", city: "", country: "", lat: null, lng: null };

export const blankRow = (values: Partial<BulkRow> = {}): BulkRow => ({
  name: "",
  slug: "",
  description: "",
  eventDate: "",
  place: NOWHERE,
  admins: [],
  pendingSlackIds: [],
  visibility: "auth_required",
  allowPublicSharing: true,
  ...values,
  id: crypto.randomUUID(),
});

/** The link follows the name, until somebody wrote their own. */
export function changeRow(row: BulkRow, changes: Partial<BulkRow>): BulkRow {
  const follows = changes.name !== undefined && row.slug === slugify(row.name);
  return {
    ...row,
    ...(follows && { slug: slugify(changes.name ?? "") }),
    ...changes,
  };
}

/** Everything but the name and the link of the first one. */
export function fillDown(rows: BulkRow[], picked: ReadonlySet<string>) {
  const first = rows.find((row) => picked.has(row.id));
  return rows.map((row) =>
    first && picked.has(row.id)
      ? { ...first, id: row.id, name: row.name, slug: row.slug }
      : row,
  );
}

/** What's wrong, by row. `taken` are links other albums have. */
export function findProblems(rows: BulkRow[], taken: readonly string[]) {
  const problems = new Map<string, string>();
  for (const { id, name, slug } of rows) {
    const problem = !name.trim()
      ? "It needs a name"
      : !slug
        ? "It needs a link"
        : rows.some((other) => other.id !== id && other.slug === slug)
          ? "Two of these have the same link"
          : taken.includes(slug)
            ? "Another album uses that link"
            : null;
    if (problem) problems.set(id, problem);
  }
  return problems;
}

export const COLUMNS = {
  name: "Album Name",
  description: "Description",
  date: "Date (YYYY-MM-DD)",
  location: "Location",
  admins: "Admins (Slack IDs comma separated)",
};

export const TEMPLATE = [
  Object.values(COLUMNS).join(","),
  'Example Album,This is a description,2025-01-01,San Francisco,"U123456789,U234567890"',
].join("\n");

/** Rows from a spreadsheet, with their places and admins looked up. */
export async function importRows(text: string) {
  const lines = parseTable(text).filter(
    // What it was called in older templates.
    (line) => line[COLUMNS.name] || line["Event Name"],
  );
  const slackIds = parseSlackIds(
    lines.map((line) => line[COLUMNS.admins] ?? "").join(","),
  );
  const people = slackIds.length
    ? await query("peopleBySlackId", slackIds)
    : [];
  const rows: BulkRow[] = [];
  for (const line of lines) {
    const name = line[COLUMNS.name] || line["Event Name"];
    const wanted = line[COLUMNS.location] ?? "";
    // One after another: the place search doesn't like being flooded.
    const [place] = wanted ? await findPlaces(wanted).catch(() => []) : [];
    const ids = parseSlackIds(line[COLUMNS.admins] ?? "");
    const admins = people.filter((one) => ids.includes(one.slackId ?? ""));
    rows.push(
      blankRow({
        name,
        slug: slugify(name),
        description: line[COLUMNS.description] ?? "",
        eventDate: line[COLUMNS.date] ?? "",
        place: place ?? { ...NOWHERE, name: wanted },
        admins,
        pendingSlackIds: ids.filter(
          (id) => !admins.some((one) => one.slackId === id),
        ),
      }),
    );
  }
  return rows;
}
