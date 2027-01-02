import {
  IconBrandBluesky,
  IconBrandDiscord,
  IconBrandGithub,
  IconBrandInstagram,
  IconBrandLinkedin,
  IconBrandMastodon,
  IconBrandReddit,
  IconBrandTelegram,
  IconBrandTiktok,
  IconBrandTwitch,
  IconBrandX,
  IconWorld,
} from "@tabler/icons-react";

type Social = {
  key: string;
  label: string;
  icon: typeof IconWorld;
  placeholder?: string;
  /** Without one it's only text. */
  url?: (value: string) => string | undefined;
  /** Show the label instead of what was filled in. */
  plain?: boolean;
};

const on = (base: string) => (value: string) =>
  base + encodeURIComponent(value.replace(/^@/, ""));

/** Only real web addresses: a link with any other scheme could run code. */
function website(value: string) {
  const url = URL.parse(
    /^https?:\/\//i.test(value) ? value : `https://${value}`,
  );
  return url?.protocol.startsWith("http") ? url.href : undefined;
}

export const SOCIALS: readonly Social[] = [
  {
    key: "website",
    label: "Website",
    icon: IconWorld,
    placeholder: "https://example.com",
    url: website,
    plain: true,
  },
  {
    key: "github",
    label: "GitHub",
    icon: IconBrandGithub,
    url: on("https://github.com/"),
  },
  {
    key: "twitter",
    label: "X (Twitter)",
    icon: IconBrandX,
    url: on("https://x.com/"),
  },
  {
    key: "instagram",
    label: "Instagram",
    icon: IconBrandInstagram,
    url: on("https://instagram.com/"),
  },
  {
    key: "bluesky",
    label: "Bluesky",
    icon: IconBrandBluesky,
    placeholder: "username.bsky.social",
    url: on("https://bsky.app/profile/"),
  },
  {
    key: "mastodon",
    label: "Mastodon",
    icon: IconBrandMastodon,
    placeholder: "@user@instance.social",
    url: (value) => {
      const [, user, host] = /^@?([^@]+)@([\w.-]+)$/.exec(value) ?? [];
      return user && website(`${host}/@${encodeURIComponent(user)}`);
    },
    plain: true,
  },
  {
    key: "linkedin",
    label: "LinkedIn",
    icon: IconBrandLinkedin,
    url: on("https://linkedin.com/in/"),
    plain: true,
  },
  { key: "discord", label: "Discord", icon: IconBrandDiscord },
  {
    key: "reddit",
    label: "Reddit",
    icon: IconBrandReddit,
    url: on("https://reddit.com/user/"),
  },
  {
    key: "telegram",
    label: "Telegram",
    icon: IconBrandTelegram,
    url: on("https://t.me/"),
  },
  {
    key: "twitch",
    label: "Twitch",
    icon: IconBrandTwitch,
    url: on("https://twitch.tv/"),
  },
  {
    key: "tiktok",
    label: "TikTok",
    icon: IconBrandTiktok,
    url: (value) =>
      `https://tiktok.com/@${encodeURIComponent(value.replace(/^@/, ""))}`,
  },
];

export type SocialLinks = Record<string, string>;

/** Without the ones that were left empty. */
export const filledIn = (links: SocialLinks) =>
  Object.fromEntries(
    Object.entries(links)
      .map(([key, value]) => [key, value.trim()])
      .filter(([, value]) => value),
  ) as SocialLinks;
