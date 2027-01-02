const STEPS = [
  [60, "s"],
  [60, "m"],
  [24, "h"],
  [7, "d"],
  [4.35, "w"],
  [12, "mo"],
] as const;

/** "5m", "3d". Short enough to stand next to anything. */
export function timeAgo(date: string | Date) {
  let amount = Math.max(1, (Date.now() - new Date(date).getTime()) / 1000);
  if (amount < 60) return "now";
  for (const [size, unit] of STEPS) {
    if (amount < size) return `${Math.floor(amount)}${unit}`;
    amount /= size;
  }
  return `${Math.floor(amount)}y`;
}

const day = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  year: "numeric",
  timeZone: "UTC",
});
const dayAndTime = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  year: "numeric",
  hour: "numeric",
  minute: "2-digit",
  timeZone: "UTC",
});

/** In UTC: the same on the server and in every browser. */
export const formatDay = (date: string | Date) => day.format(new Date(date));
export const formatDayAndTime = (date: string | Date) =>
  dayAndTime.format(new Date(date));
