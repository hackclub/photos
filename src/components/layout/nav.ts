import {
  IconLayoutGridFilled,
  IconLibraryFilled,
  IconMapPinFilled,
} from "@tabler/icons-react";

export const NAV = [
  { href: "/", label: "Photos", icon: IconLayoutGridFilled },
  { href: "/events", label: "Albums", icon: IconLibraryFilled },
  { href: "/map", label: "Map", icon: IconMapPinFilled },
] as const;

export const isIn = (href: string, path: string) =>
  href === "/"
    ? path === "/"
    : path.startsWith(href) ||
      (href === "/events" && path.startsWith("/series"));

export const profileOf = (user: { id: string; handle: string | null }) =>
  `/users/${user.handle ?? user.id}`;
