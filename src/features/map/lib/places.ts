import { NOMINATIM_API_URL } from "@/lib/constants";

export type Place = {
  /** Short, like "Tokyo Tower" or "Tokyo". */
  name: string;
  /** Where that is, for telling two Springfields apart. */
  detail: string;
  city: string;
  country: string;
  lat: number;
  lng: number;
};

type Answer = {
  name?: string;
  display_name: string;
  address?: Record<string, string | undefined>;
  lat: string;
  lon: string;
};

/** Pasted from a map app: "35.6586, 139.7454". */
export function parseCoordinates(text: string): Place | null {
  const match = /^\s*(-?\d+(?:\.\d+)?)\s*[,;\s]\s*(-?\d+(?:\.\d+)?)\s*$/.exec(
    text,
  );
  if (!match) return null;
  const [lat, lng] = [Number(match[1]), Number(match[2])];
  if (Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
  const detail = "This exact spot";
  return { name: `${lat}, ${lng}`, detail, city: "", country: "", lat, lng };
}

function toPlace({ name, display_name, address: at = {}, lat, lon }: Answer) {
  const parts = display_name.split(", ");
  const city = at.city || at.town || at.village || at.municipality;
  return {
    name: name || parts[0],
    detail: parts.slice(1).join(", "),
    city: city || at.county || at.state || "",
    country: at.country || "",
    lat: Number(lat),
    lng: Number(lon),
  };
}

export async function findPlaces(text: string, signal?: AbortSignal) {
  const spot = parseCoordinates(text);
  if (spot) return [spot];
  const query = new URLSearchParams({
    format: "json",
    limit: "6",
    addressdetails: "1",
    "accept-language": "en",
    q: text,
  });
  const response = await fetch(`${NOMINATIM_API_URL}/search?${query}`, {
    signal,
  });
  if (!response.ok) throw new Error(`Place search: ${response.status}`);
  return ((await response.json()) as Answer[]).map(toPlace);
}
