import { readFile } from "node:fs/promises";
import path from "node:path";
import { ImageResponse } from "next/og";
import type { CSSProperties, ReactElement } from "react";

export const OG_WIDTH = 1200;
export const OG_HEIGHT = 630;

/** The same colours as the site (see globals.css). */
const C = {
  canvas: "#141414",
  raised: "#292929",
  ink: "#f8f4e3",
  muted: "#bfb8aa",
};

const SUCCESS_CACHE =
  "public, max-age=300, s-maxage=300, stale-while-revalidate=60";
const FALLBACK_CACHE = "public, max-age=60, s-maxage=300";

/** The site's lettering, in pieces by alphabet, and its text font. */
const LETTERING = [
  "shantell",
  "shantell-latin",
  "shantell-latin-ext",
  "shantell-cyrillic",
  "shantell-vietnamese",
];
const FONTS = [...LETTERING, "figtree"];
const lettering = [...LETTERING, "figtree"].join(", ");
const text = ["figtree", ...LETTERING].join(", ");

type Assets = { fonts: { name: string; data: ArrayBuffer }[]; logo: string };
const globalCache = globalThis as typeof globalThis & {
  __ogAssets?: Promise<Assets>;
};

async function loadAssets(): Promise<Assets> {
  const [logo, ...fonts] = await Promise.all([
    readFile(path.join(process.cwd(), "public/brand/wordmark.png")),
    ...FONTS.map((name) =>
      readFile(path.join(process.cwd(), "assets/og", `${name}.ttf`)),
    ),
  ]);
  return {
    logo: `data:image/png;base64,${logo.toString("base64")}`,
    fonts: fonts.map((file, i) => ({
      name: FONTS[i],
      data: file.buffer.slice(
        file.byteOffset,
        file.byteOffset + file.byteLength,
      ) as ArrayBuffer,
    })),
  };
}

function getAssets() {
  globalCache.__ogAssets ??= loadAssets().catch((error) => {
    globalCache.__ogAssets = undefined;
    throw error;
  });
  return globalCache.__ogAssets;
}

/** A photo as a data URL, and its shape: photos are never cropped. */
export type OgImage = { src: string; aspect: number };

export type OgScene =
  | { kind: "photo"; image: OgImage; title: string; subtitle?: string }
  | { kind: "pile"; images: OgImage[]; title?: string; subtitle?: string }
  | { kind: "locked"; title: string; subtitle: string };

const clamp = (lines: number) =>
  ({
    display: "block",
    lineClamp: lines,
    textOverflow: "ellipsis",
    overflow: "hidden",
    wordBreak: "break-word",
  }) as const;

function Wordmark({ logo, width }: { logo: string; width: number }) {
  return <img src={logo} alt="" width={width} height={width * 0.495} />;
}

/** One print lying on the table, by its middle. */
function Print({
  image,
  x,
  y,
  size,
  turn,
}: {
  /** Nothing means it's lying face down. */
  image?: OgImage;
  x: number;
  y: number;
  /** About as big as a square with sides this long. */
  size: number;
  turn: number;
}) {
  const aspect = Math.min(2.2, Math.max(0.5, image?.aspect ?? 1.4));
  const w = Math.round(size * Math.sqrt(aspect));
  const h = Math.round(size / Math.sqrt(aspect));
  return (
    <div
      style={{
        display: "flex",
        position: "absolute",
        left: x - w / 2,
        top: y - h / 2,
        width: w,
        height: h,
        overflow: "hidden",
        borderRadius: 12,
        background: C.raised,
        boxShadow: "0 14px 34px rgba(0, 0, 0, 0.6)",
        transform: `rotate(${turn}deg)`,
      }}
    >
      {image ? (
        <img
          src={image.src}
          alt=""
          style={{
            // A little over the edge, or a line of the frame shows.
            position: "absolute",
            left: -8,
            top: -8,
            width: w + 16,
            height: h + 16,
            objectFit: "cover",
          }}
        />
      ) : null}
    </div>
  );
}

/** Where prints land, back to front. The last one is on top. */
const SPOTS: Record<
  number,
  [x: number, y: number, size: number, turn: number][]
> = {
  1: [[850, 315, 470, 3]],
  2: [
    [985, 220, 370, 9],
    [760, 385, 400, -5],
  ],
  3: [
    [1020, 175, 340, 9],
    [1000, 480, 340, -7],
    [755, 320, 400, -3],
  ],
  4: [
    [735, 145, 300, -8],
    [1055, 150, 320, 8],
    [1050, 490, 330, -6],
    [765, 415, 370, 4],
  ],
  5: [
    [720, 120, 280, -9],
    [1085, 130, 300, 9],
    [690, 520, 280, 7],
    [1080, 520, 310, -7],
    [885, 320, 380, 3],
  ],
  6: [
    [705, 115, 270, -9],
    [935, 85, 260, 5],
    [1130, 220, 290, 11],
    [690, 525, 270, 8],
    [1090, 520, 310, -7],
    [880, 330, 370, 3],
  ],
};

/** Long names get smaller letters before they get cut off. */
function titleSize(title: string) {
  const longest = Math.max(...title.split(/\s+/).map((word) => word.length));
  const byLine = title.length <= 12 ? 92 : title.length <= 26 ? 74 : 56;
  return Math.min(byLine, Math.floor(680 / Math.max(longest, 1)));
}

const table: CSSProperties = {
  display: "flex",
  position: "relative",
  width: OG_WIDTH,
  height: OG_HEIGHT,
  overflow: "hidden",
  background: C.canvas,
  color: C.ink,
  fontFamily: text,
};

/** Albums, folders, people and pages: a name next to a pile of its photos. */
function Pile({
  logo,
  title,
  subtitle,
  images,
  blank = false,
}: {
  logo: string;
  /** Without one, it's the front page. */
  title?: string;
  subtitle?: string;
  images: OgImage[];
  blank?: boolean;
}) {
  const spots = SPOTS[blank ? 3 : Math.min(images.length, 6)] ?? [];
  const width = spots.length > 0 ? 470 : 1000;
  return (
    <div style={table}>
      {spots.map(([x, y, size, turn], i) => (
        <Print
          key={`${x}-${y}`}
          // The first photo is the one on top.
          image={blank ? undefined : images[spots.length - 1 - i]}
          x={x}
          y={y}
          size={size}
          turn={turn}
        />
      ))}
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          justifyContent: title ? "space-between" : "center",
          position: "absolute",
          left: 60,
          top: 56,
          width,
          height: OG_HEIGHT - 112,
        }}
      >
        <Wordmark logo={logo} width={title ? 190 : 440} />
        <div style={{ display: "flex", flexDirection: "column" }}>
          {title ? (
            <div
              style={{
                ...clamp(3),
                fontFamily: lettering,
                fontSize: titleSize(title),
                lineHeight: 1.2,
              }}
            >
              {title}
            </div>
          ) : null}
          {subtitle ? (
            <div
              style={{
                ...clamp(2),
                marginTop: title ? 12 : 34,
                fontSize: 30,
                lineHeight: 1.3,
                color: C.muted,
              }}
            >
              {subtitle}
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}

/** One photo, whole, with its words under it or next to it. */
function OnePhoto({
  logo,
  image,
  title,
  subtitle,
}: {
  logo: string;
  image: OgImage;
  title: string;
  subtitle?: string;
}) {
  const tall = image.aspect < 1.15;
  const room = tall ? { w: 660, h: 566 } : { w: 1136, h: 474 };
  const w = Math.round(Math.min(room.w, room.h * image.aspect));
  const h = Math.round(w / image.aspect);
  const words = (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        flex: 1,
        minWidth: 0,
      }}
    >
      <div
        style={{
          ...clamp(tall ? 4 : 1),
          fontFamily: lettering,
          fontSize: tall ? Math.min(60, titleSize(title)) : 42,
          lineHeight: 1.2,
        }}
      >
        {title}
      </div>
      {subtitle ? (
        <div
          style={{
            ...clamp(tall ? 2 : 1),
            marginTop: tall ? 16 : 4,
            fontSize: 26,
            lineHeight: 1.3,
            color: C.muted,
          }}
        >
          {subtitle}
        </div>
      ) : null}
    </div>
  );
  const photo = (
    <img
      src={image.src}
      alt=""
      width={w}
      height={h}
      style={{ borderRadius: 12, transform: "rotate(-1.4deg)" }}
    />
  );
  if (tall) {
    return (
      <div style={{ ...table, alignItems: "center", padding: "0 56px" }}>
        {photo}
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            justifyContent: "space-between",
            flex: 1,
            minWidth: 0,
            height: 510,
            marginLeft: 60,
          }}
        >
          <Wordmark logo={logo} width={190} />
          <div style={{ display: "flex" }}>{words}</div>
        </div>
      </div>
    );
  }
  return (
    <div style={{ ...table, flexDirection: "column", alignItems: "center" }}>
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          width: OG_WIDTH,
          height: 516,
        }}
      >
        {photo}
      </div>
      <div
        style={{
          display: "flex",
          alignItems: "center",
          width: OG_WIDTH - 112,
          height: 98,
        }}
      >
        {words}
        <div style={{ display: "flex", marginLeft: 40 }}>
          <Wordmark logo={logo} width={150} />
        </div>
      </div>
    </div>
  );
}

function renderScene(scene: OgScene, logo: string): ReactElement {
  if (scene.kind === "photo") return <OnePhoto logo={logo} {...scene} />;
  if (scene.kind === "locked") {
    return (
      <Pile
        logo={logo}
        title={scene.title}
        subtitle={scene.subtitle}
        images={[]}
        blank
      />
    );
  }
  return <Pile logo={logo} {...scene} />;
}

export async function renderOg(
  scene: OgScene,
  options: { cache?: "success" | "short" | "private" } = {},
) {
  const { fonts, logo } = await getAssets();
  const cacheKind = options.cache ?? "success";
  return new ImageResponse(renderScene(scene, logo), {
    width: OG_WIDTH,
    height: OG_HEIGHT,
    fonts: fonts.map((font) => ({
      ...font,
      weight: 400 as const,
      style: "normal" as const,
    })),
    headers: {
      "Cache-Control":
        cacheKind === "private"
          ? "private, no-store"
          : cacheKind === "success"
            ? SUCCESS_CACHE
            : FALLBACK_CACHE,
      ...(cacheKind === "private" ? { "CDN-Cache-Control": "no-store" } : {}),
    },
  });
}

export const BRAND_TAGLINE = "Every photo from every Hack Club event.";

/** The front page, or any page by its name. */
export function brandScene(
  overrides: Partial<{
    title: string;
    subtitle: string;
    images: OgImage[];
  }> = {},
): OgScene {
  return {
    kind: "pile",
    title: overrides.title,
    subtitle: overrides.subtitle ?? BRAND_TAGLINE,
    images: overrides.images ?? [],
  };
}
