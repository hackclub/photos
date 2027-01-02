"use server";
import { NOMINATIM_API_URL } from "@/lib/constants";
import { getUserContext } from "@/server/auth/policy";
import { getSession } from "@/server/auth/session";
import { logger } from "@/server/logger";
export async function searchLocation(query: string) {
  const normalizedQuery = query.trim().slice(0, 200);
  if (!normalizedQuery) return { success: true, locations: [] };
  try {
    const session = await getSession();
    const user = await getUserContext(session?.id);
    if (!user || user.isBanned) {
      return { success: false, error: "Unauthorized" };
    }
    const response = await fetch(
      `${NOMINATIM_API_URL}/search?format=json&q=${encodeURIComponent(normalizedQuery)}&limit=1&addressdetails=1`,
      {
        headers: {
          "User-Agent": "Hack Club Photos App",
        },
        signal: AbortSignal.timeout(5_000),
      },
    );
    if (!response.ok) throw new Error("Failed to search location");
    const data = await response.json();
    interface NominatimResult {
      display_name: string;
      address?: {
        city?: string;
        town?: string;
        village?: string;
        county?: string;
        country?: string;
      };
      lat: string;
      lon: string;
    }
    const locations = (data as NominatimResult[]).map((item) => ({
      displayName: item.display_name,
      city:
        item.address?.city ||
        item.address?.town ||
        item.address?.village ||
        item.address?.county ||
        "",
      country: item.address?.country || "",
      latitude: parseFloat(item.lat),
      longitude: parseFloat(item.lon),
    }));
    return { success: true, locations };
  } catch (error) {
    logger.error("Error searching location:", error);
    return { success: false, error: "Failed to search location" };
  }
}
