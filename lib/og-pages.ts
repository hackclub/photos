/** Public card copy lives alongside its matching page URL, not in two registries. */
export const OG_PAGES = {
  albums: {
    title: "Albums",
    description: "Photos from Hack Club events, organized by album.",
    path: "/events",
  },
  folders: {
    title: "Folders",
    description: "Albums that belong together.",
    path: "/series",
  },
  map: {
    title: "Map",
    description: "Where all the photos were taken.",
    path: "/map",
  },
  search: {
    title: "Search",
    description: "Find photos, albums and people.",
    path: "/search",
  },
  developer: {
    title: "Make something",
    description: "Use Hack Club photos in your own projects.",
    path: "/developer",
  },
  signin: {
    title: "Sign in",
    description: "Sign in to see and share Hack Club photos.",
    path: "/auth/signin",
  },
  admin: {
    title: "Admin",
    description: "For the people who run it.",
    path: "/admin",
    noIndex: true,
  },
  "data-export": {
    title: "Your stuff",
    description: "Take your photos home and pick who sees what.",
    path: "/settings/data-export",
    noIndex: true,
  },
  private: {
    title: "Hack Club Photos",
    description: "Sign in to see it.",
    path: "/",
    noIndex: true,
  },
} as const;

export type OgPage = keyof typeof OG_PAGES;
export const OG_VERSION = "5";
