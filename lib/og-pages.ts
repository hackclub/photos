/** Public card copy lives alongside its matching page URL, not in two registries. */
export const OG_PAGES = {
  albums: {
    title: "Albums",
    description: "Photos from Hack Club events, organized by album.",
    path: "/events",
  },
  folders: {
    title: "Folders",
    description: "Explore collections of Hack Club photo albums.",
    path: "/series",
  },
  map: {
    title: "Photo Map",
    description: "Explore Hack Club photos around the world.",
    path: "/map",
  },
  search: {
    title: "Search",
    description: "Find photos, albums and people.",
    path: "/search",
  },
  developer: {
    title: "Developer API",
    description: "Build with the Hack Club Photos API.",
    path: "/developer",
  },
  signin: {
    title: "Sign in",
    description: "Sign in to see and share Hack Club photos.",
    path: "/auth/signin",
  },
  admin: {
    title: "Administration",
    description: "Hack Club Photos administration.",
    path: "/admin",
    noIndex: true,
  },
  "data-export": {
    title: "Data & privacy",
    description: "Manage your Hack Club Photos data.",
    path: "/settings/data-export",
    noIndex: true,
  },
  private: {
    title: "Hack Club Photos",
    description: "Sign in to view this content.",
    path: "/",
    noIndex: true,
  },
} as const;

export type OgPage = keyof typeof OG_PAGES;
export const OG_VERSION = "4";
