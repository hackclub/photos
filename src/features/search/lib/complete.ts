import type { Suggestion } from "@/features/search/queries";
import {
  OPERATORS,
  type OperatorInfo,
  type OperatorKey,
  quoteIfNeeded,
  tokenize,
  unquote,
} from "./query-language";

/** What the caret is in: a word, or the value of an operator like `from:`. */
export type Spot = {
  start: number;
  end: number;
  operator: OperatorInfo | null;
  partial: string;
};

export type Option =
  | { kind: "operator"; operator: OperatorInfo }
  | { kind: "value"; key: OperatorKey; suggestion: Suggestion }
  | { kind: "recent"; query: string };

/** What the server has to be asked for. */
const REMOTE: Partial<Record<OperatorKey, "person" | "album" | "folder">> = {
  from: "person",
  with: "person",
  in: "album",
  folder: "folder",
};
export const remoteKind = ({ operator }: Spot) =>
  operator ? (REMOTE[operator.key] ?? null) : null;

export function spotAt(input: string, caret: number): Spot {
  const token = tokenize(input).find(
    ({ start, end }) => caret >= start && caret <= end,
  );
  if (!token) return { start: caret, end: caret, operator: null, partial: "" };
  const { raw, start, end } = token;
  const colon = raw.indexOf(":");
  const key = raw.slice(0, Math.max(0, colon)).toLowerCase();
  const operator = OPERATORS.find((one) => one.key === key) ?? null;
  const partial = operator ? unquote(raw.slice(colon + 1)) : raw;
  return { start, end, operator, partial };
}

export function optionsFor(
  input: string,
  { operator, partial }: Spot,
  remote: readonly Suggestion[],
  recent: readonly string[],
): Option[] {
  const word = partial.toLowerCase();
  if (!input.trim()) {
    return [
      ...recent.map((query) => ({ kind: "recent" as const, query })),
      ...OPERATORS.map((one) => ({ kind: "operator" as const, operator: one })),
    ];
  }
  if (operator) {
    const fixed = (operator.values ?? []).filter(
      ({ value, label }) =>
        value.startsWith(word) || label.toLowerCase().startsWith(word),
    );
    return [...remote, ...fixed].map((suggestion) => ({
      kind: "value",
      key: operator.key,
      suggestion,
    }));
  }
  return OPERATORS.filter(
    ({ key }) => word && key.startsWith(word) && key !== word,
  ).map((one) => ({ kind: "operator", operator: one }));
}

/** The text with what you picked in it, and where the caret goes. */
export function complete(
  input: string,
  spot: Spot,
  option: Exclude<Option, { kind: "recent" }>,
) {
  const text =
    option.kind === "operator"
      ? `${option.operator.key}:`
      : `${option.key}:${quoteIfNeeded(option.suggestion.value)} `;
  return {
    text: `${input.slice(0, spot.start)}${text}${input.slice(spot.end).trimStart()}`,
    caret: spot.start + text.length,
  };
}
