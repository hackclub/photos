import "server-only";
import { adminQueries } from "@/features/admin/queries";
import { faceQueries } from "@/features/faces/queries";
import { libraryQueries } from "@/features/gallery/queries";
import { photoQueries } from "@/features/lightbox/queries";
import { mapQueries } from "@/features/map/queries";
import { searchQueries } from "@/features/search/queries";
import { signageQueries } from "@/features/signage/queries";
import { userQueries } from "@/features/users/queries";

/** Everything a browser may ask for with `query()`. Each one checks access. */
export const queries = {
  ...libraryQueries,
  ...photoQueries,
  ...searchQueries,
  ...mapQueries,
  ...signageQueries,
  ...userQueries,
  ...faceQueries,
  ...adminQueries,
};
