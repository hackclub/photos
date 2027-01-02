"use client";

import { useState } from "react";

const KEY = "photos.recentSearches";
const MOST = 8;

function read(): string[] {
  try {
    const stored = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    return Array.isArray(stored) ? stored.slice(0, MOST) : [];
  } catch {
    return [];
  }
}

/** Only for things that appear in the browser: the first frame has these. */
export function useRecentSearches() {
  const [recent, setRecent] = useState(read);
  const save = (next: string[]) => {
    setRecent(next);
    try {
      localStorage.setItem(KEY, JSON.stringify(next));
    } catch {}
  };
  return {
    recent,
    remember: (query: string) =>
      save([query, ...recent.filter((one) => one !== query)].slice(0, MOST)),
    forget: () => save([]),
  };
}
