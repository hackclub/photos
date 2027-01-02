import type {
  HasFlag,
  LibraryFilters,
  Orientation,
} from "@/lib/library-filters";

/**
 * Slack-style search language.
 *
 *   from:@Tom         uploaded by      in:Outernet / in:"Hack Night"   album
 *   with:@Tom         person in photo  folder:Haven                    folder
 *   before:2025-10-01 after:2025-06-01 on:2025-06-20 during:2025-06 / during:june
 *   has:location|comments|caption|likes    is:liked|mine|photo|video
 *   type:photo|video  camera:canon         orientation:portrait|landscape|square
 *
 * Anything that is not an operator is free text.
 */
export type OperatorKey =
  | "from"
  | "in"
  | "folder"
  | "with"
  | "before"
  | "after"
  | "on"
  | "during"
  | "has"
  | "is"
  | "type"
  | "camera"
  | "orientation";

export type OperatorInfo = {
  key: OperatorKey;
  description: string;
  example: string;
  /** Fixed value choices, if the operator has a closed set. */
  values?: { value: string; label: string }[];
};

export const OPERATORS: OperatorInfo[] = [
  {
    key: "from",
    description: "Photos uploaded by someone",
    example: "from:@Tom",
  },
  {
    key: "with",
    description: "Photos with a person in them",
    example: "with:@Tom",
  },
  { key: "in", description: "Photos in an album", example: "in:Outernet" },
  {
    key: "folder",
    description: "Photos in a folder",
    example: "folder:Haven",
  },
  {
    key: "after",
    description: "Taken after a date",
    example: "after:2025-06-01",
    values: [
      { value: "today", label: "Today" },
      { value: "yesterday", label: "Yesterday" },
      { value: "week", label: "Past week" },
      { value: "month", label: "Past month" },
      { value: "year", label: "Past year" },
    ],
  },
  {
    key: "before",
    description: "Taken before a date",
    example: "before:2025-10-01",
    values: [
      { value: "today", label: "Today" },
      { value: "yesterday", label: "Yesterday" },
      { value: "week", label: "A week ago" },
      { value: "month", label: "A month ago" },
      { value: "year", label: "A year ago" },
    ],
  },
  { key: "on", description: "Taken on a day", example: "on:2025-06-20" },
  {
    key: "during",
    description: "Taken in a month or year",
    example: "during:2025-06",
    values: [
      { value: String(new Date().getUTCFullYear()), label: "This year" },
      { value: String(new Date().getUTCFullYear() - 1), label: "Last year" },
    ],
  },
  {
    key: "has",
    description: "Has a location, comments, caption or likes",
    example: "has:location",
    values: [
      { value: "location", label: "A location" },
      { value: "comments", label: "Comments" },
      { value: "caption", label: "A caption" },
      { value: "likes", label: "Likes" },
    ],
  },
  {
    key: "is",
    description: "Liked by you, your uploads, photos or videos",
    example: "is:liked",
    values: [
      { value: "liked", label: "Liked by you" },
      { value: "mine", label: "Uploaded by you" },
      { value: "photo", label: "A photo" },
      { value: "video", label: "A video" },
    ],
  },
  {
    key: "type",
    description: "Photos or videos",
    example: "type:video",
    values: [
      { value: "photo", label: "Photos" },
      { value: "video", label: "Videos" },
    ],
  },
  {
    key: "camera",
    description: "Camera make or model",
    example: "camera:canon",
  },
  {
    key: "orientation",
    description: "Portrait, landscape or square",
    example: "orientation:portrait",
    values: [
      { value: "portrait", label: "Portrait" },
      { value: "landscape", label: "Landscape" },
      { value: "square", label: "Square" },
    ],
  },
];

const OPERATOR_KEYS = new Set<string>(
  OPERATORS.map((operator) => operator.key),
);

export type Term = {
  key: OperatorKey;
  value: string;
  /** The exact text in the query, e.g. `from:@Tom`. */
  raw: string;
  start: number;
  end: number;
};

export type ParsedQuery = {
  text: string;
  terms: Term[];
};

type Token = { raw: string; start: number; end: number };

/** Split on whitespace, keeping `key:"quoted value"` together. */
export function tokenize(input: string): Token[] {
  const tokens: Token[] = [];
  let i = 0;
  while (i < input.length) {
    while (i < input.length && /\s/.test(input[i])) i++;
    if (i >= input.length) break;
    const start = i;
    let quoted = false;
    while (i < input.length && (quoted || !/\s/.test(input[i]))) {
      if (input[i] === '"') quoted = !quoted;
      i++;
    }
    tokens.push({ raw: input.slice(start, i), start, end: i });
  }
  return tokens;
}

export function unquote(value: string) {
  const trimmed = value.trim();
  return trimmed.startsWith('"') && trimmed.endsWith('"') && trimmed.length >= 2
    ? trimmed.slice(1, -1)
    : trimmed.replace(/^"/, "");
}

export function quoteIfNeeded(value: string) {
  return /\s/.test(value) ? `"${value}"` : value;
}

export function parseQuery(input: string): ParsedQuery {
  const terms: Term[] = [];
  const words: string[] = [];
  for (const token of tokenize(input)) {
    const colon = token.raw.indexOf(":");
    if (colon > 0) {
      const key = token.raw.slice(0, colon).toLowerCase();
      const value = unquote(token.raw.slice(colon + 1));
      if (OPERATOR_KEYS.has(key) && value) {
        terms.push({
          key: key as OperatorKey,
          value,
          raw: token.raw,
          start: token.start,
          end: token.end,
        });
        continue;
      }
    }
    words.push(token.raw);
  }
  return { text: words.join(" ").trim(), terms };
}

/** Remove one term (by position) from the query string. */
export function removeTerm(input: string, term: Term) {
  return `${input.slice(0, term.start)}${input.slice(term.end)}`
    .replace(/\s{2,}/g, " ")
    .trimStart();
}

// ---------------------------------------------------------------- dates ----

const MONTHS = [
  "january",
  "february",
  "march",
  "april",
  "may",
  "june",
  "july",
  "august",
  "september",
  "october",
  "november",
  "december",
];

function iso(date: Date) {
  return date.toISOString().slice(0, 10);
}

function shift(base: Date, days: number) {
  const date = new Date(base);
  date.setUTCDate(date.getUTCDate() + days);
  return date;
}

/** `today`, `yesterday`, `week`, `month`, `year`, or an ISO date. */
function resolveInstant(value: string, now: Date): string | null {
  const v = value.toLowerCase();
  if (v === "today") return iso(now);
  if (v === "yesterday") return iso(shift(now, -1));
  if (v === "week") return iso(shift(now, -7));
  if (v === "month") {
    const d = new Date(now);
    d.setUTCMonth(d.getUTCMonth() - 1);
    return iso(d);
  }
  if (v === "year") {
    const d = new Date(now);
    d.setUTCFullYear(d.getUTCFullYear() - 1);
    return iso(d);
  }
  if (/^\d{4}-\d{2}-\d{2}$/.test(v)) return v;
  return null;
}

/** `2025`, `2025-06`, `june`, `june-2025` -> inclusive range. */
function resolveDuring(
  value: string,
  now: Date,
): { from: string; to: string } | null {
  const v = value.toLowerCase().replace(/\s+/g, "-");
  let match = /^(\d{4})$/.exec(v);
  if (match) return { from: `${match[1]}-01-01`, to: `${match[1]}-12-31` };
  match = /^(\d{4})-(\d{2})$/.exec(v);
  if (match) {
    const last = new Date(Date.UTC(Number(match[1]), Number(match[2]), 0));
    return { from: `${match[1]}-${match[2]}-01`, to: iso(last) };
  }
  match = /^([a-z]+)(?:-(\d{4}))?$/.exec(v);
  if (match) {
    const index = MONTHS.findIndex((name) =>
      name.startsWith(match?.[1] ?? "#"),
    );
    if (index >= 0 && (match[1] as string).length >= 3) {
      const year = match[2] ? Number(match[2]) : now.getUTCFullYear();
      const last = new Date(Date.UTC(year, index + 1, 0));
      return {
        from: `${year}-${String(index + 1).padStart(2, "0")}-01`,
        to: iso(last),
      };
    }
  }
  return null;
}

// -------------------------------------------------------------- filters ----

export function queryToFilters(
  parsed: ParsedQuery,
  now = new Date(),
): LibraryFilters {
  const filters: LibraryFilters = {};
  if (parsed.text) filters.text = parsed.text;
  const push = (
    key: "uploaders" | "albums" | "folders" | "people",
    value: string,
  ) => {
    const list: string[] = filters[key] ?? [];
    list.push(value.replace(/^@/, ""));
    filters[key] = list;
  };

  for (const term of parsed.terms) {
    const value = term.value;
    switch (term.key) {
      case "from":
        push("uploaders", value);
        break;
      case "with":
        push("people", value);
        break;
      case "in":
        push("albums", value.replace(/^#/, ""));
        break;
      case "folder":
        push("folders", value);
        break;
      case "after": {
        const d = resolveInstant(value, now);
        if (d)
          filters.from = !filters.from || d > filters.from ? d : filters.from;
        break;
      }
      case "before": {
        const d = resolveInstant(value, now);
        if (d) filters.to = !filters.to || d < filters.to ? d : filters.to;
        break;
      }
      case "on": {
        const d = resolveInstant(value, now);
        if (d) {
          filters.from = d;
          filters.to = d;
        }
        break;
      }
      case "during": {
        const range = resolveDuring(value, now);
        if (range) {
          filters.from = range.from;
          filters.to = range.to;
        }
        break;
      }
      case "has": {
        const flag = value.toLowerCase();
        if (["location", "comments", "caption", "likes"].includes(flag)) {
          const list = filters.has ?? [];
          list.push(flag as HasFlag);
          filters.has = list;
        }
        break;
      }
      case "is": {
        const flag = value.toLowerCase();
        if (flag === "liked") filters.liked = true;
        else if (flag === "mine") filters.mine = true;
        else if (flag === "photo" || flag === "video") filters.type = flag;
        break;
      }
      case "type": {
        const flag = value.toLowerCase();
        if (flag === "photo" || flag === "video") filters.type = flag;
        else if (flag === "photos") filters.type = "photo";
        else if (flag === "videos") filters.type = "video";
        break;
      }
      case "camera":
        filters.camera = value;
        break;
      case "orientation": {
        const flag = value.toLowerCase();
        if (["portrait", "landscape", "square"].includes(flag)) {
          filters.orientation = flag as Orientation;
        }
        break;
      }
    }
  }
  return filters;
}

/** Human label for a term, used on removable chips. */
export function describeTerm(term: Term): string {
  const value = term.value.replace(/^@/, "");
  switch (term.key) {
    case "from":
      return `From ${value}`;
    case "with":
      return `With ${value}`;
    case "in":
      return `In ${value}`;
    case "folder":
      return `Folder ${value}`;
    case "before":
      return `Before ${value}`;
    case "after":
      return `After ${value}`;
    case "on":
      return `On ${value}`;
    case "during":
      return `During ${value}`;
    case "has":
      return `Has ${value}`;
    case "is":
      return `Is ${value}`;
    case "type":
      return `Type ${value}`;
    case "camera":
      return `Camera ${value}`;
    case "orientation":
      return value[0]?.toUpperCase() + value.slice(1);
  }
}
