import { getProviderData } from "@flags-sdk/vercel";
import { createFlagsDiscoveryEndpoint } from "flags/next";
import * as flags from "@/server/flags";

export const GET = createFlagsDiscoveryEndpoint(async () => {
  return await getProviderData(flags);
});
