/**
 * Camera data minus anything saying where someone was, such as a home. The map
 * uses the location columns, which admins can clear; this is the raw copy.
 */
export function withoutLocation<T>(data: T): T {
  if (Array.isArray(data)) return data.map(withoutLocation) as T;
  if (!data || typeof data !== "object" || data instanceof Date) return data;
  return Object.fromEntries(
    Object.entries(data)
      .filter(([key]) => !/gps|latitude|longitude|location/i.test(key))
      .map(([key, value]) => [key, withoutLocation(value)]),
  ) as T;
}
