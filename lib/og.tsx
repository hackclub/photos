import { readFile } from "node:fs/promises";
import path from "node:path";
import { ImageResponse } from "next/og";
import type { ReactElement } from "react";

export const OG_WIDTH = 1200;
export const OG_HEIGHT = 630;

const C = {
  canvas: "#0c0c0d",
  surface: "#141416",
  ink: "#f4f4f5",
  muted: "#a3a3ab",
};

const SUCCESS_CACHE =
  "public, max-age=300, s-maxage=300, stale-while-revalidate=60";
const FALLBACK_CACHE = "public, max-age=60, s-maxage=300";

const globalCache = globalThis as typeof globalThis & {
  __ogBrandAssets?: Promise<{ font: ArrayBuffer; logo: string }>;
};

async function loadAssets() {
  const [fontBuf, logoBuf] = await Promise.all([
    readFile(
      path.join(
        process.cwd(),
        "node_modules/next/dist/compiled/@vercel/og/Geist-Regular.ttf",
      ),
    ),
    readFile(path.join(process.cwd(), "public/brand/wordmark.png")),
  ]);
  const font = fontBuf.buffer.slice(
    fontBuf.byteOffset,
    fontBuf.byteOffset + fontBuf.byteLength,
  ) as ArrayBuffer;
  return { font, logo: `data:image/png;base64,${logoBuf.toString("base64")}` };
}

function getAssets() {
  globalCache.__ogBrandAssets ??= loadAssets().catch((error) => {
    globalCache.__ogBrandAssets = undefined;
    throw error;
  });
  return globalCache.__ogBrandAssets;
}

export type OgImage = string; // data URL

export type OgScene =
  | { kind: "photo"; image: OgImage; title: string; subtitle?: string }
  | { kind: "mosaic"; images: OgImage[]; title: string; subtitle?: string }
  | { kind: "brand"; title: string; subtitle: string; images?: OgImage[] }
  | { kind: "locked"; title: string; subtitle: string };

// Geist ships only a Regular weight; a hairline stroke fakes a semibold.
const semibold = (px = 0.9) => ({
  WebkitTextStroke: `${px}px currentColor`,
});

const clamp = (lines: number) =>
  ({
    display: "block",
    lineClamp: lines,
    textOverflow: "ellipsis",
    overflow: "hidden",
  }) as const;

function Wordmark({ logo, width = 168 }: { logo: string; width?: number }) {
  return (
    <img
      src={logo}
      alt="Hack Club Photos"
      width={width}
      height={width * 0.495}
    />
  );
}

function Tile({
  src,
  style,
}: {
  src: string;
  style: Record<string, string | number>;
}) {
  return (
    <div style={{ display: "flex", background: C.surface, ...style }}>
      {/* biome-ignore lint/performance/noImgElement: rendered by satori */}
      <img
        src={src}
        alt=""
        style={{ width: "100%", height: "100%", objectFit: "cover" }}
      />
    </div>
  );
}

function Bar({
  logo,
  title,
  subtitle,
  height,
  titleSize,
  subtitleSize,
  lines,
  style,
}: {
  logo: string;
  title: string;
  subtitle?: string;
  height: number;
  titleSize: number;
  subtitleSize: number;
  lines: number;
  style?: Record<string, string | number>;
}) {
  return (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        width: "100%",
        height,
        padding: "0 48px",
        background: C.canvas,
        ...style,
      }}
    >
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          flex: 1,
          minWidth: 0,
          marginRight: 40,
        }}
      >
        <div
          style={{
            ...clamp(lines),
            fontSize: titleSize,
            lineHeight: 1.12,
            color: C.ink,
            letterSpacing: "-0.025em",
            ...semibold(titleSize > 40 ? 1 : 0.7),
          }}
        >
          {title}
        </div>
        {subtitle ? (
          <div
            style={{
              ...clamp(1),
              marginTop: 8,
              fontSize: subtitleSize,
              color: C.muted,
            }}
          >
            {subtitle}
          </div>
        ) : null}
      </div>
      <Wordmark logo={logo} />
    </div>
  );
}

function mosaic(images: OgImage[], width: number, height: number) {
  const gap = 4;
  if (images.length >= 3) {
    const left = Math.round(((width - gap) * 2) / 3);
    const right = width - gap - left;
    const h = (height - gap) / 2;
    return (
      <div
        style={{
          display: "flex",
          width,
          height,
          background: C.canvas,
        }}
      >
        <Tile src={images[0]} style={{ width: left, height }} />
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            marginLeft: gap,
            width: right,
            height,
          }}
        >
          <Tile src={images[1]} style={{ width: right, height: h }} />
          <Tile
            src={images[2]}
            style={{ width: right, height: h, marginTop: gap }}
          />
        </div>
      </div>
    );
  }
  if (images.length === 2) {
    const w = (width - gap) / 2;
    return (
      <div style={{ display: "flex", width, height, background: C.canvas }}>
        <Tile src={images[0]} style={{ width: w, height }} />
        <Tile src={images[1]} style={{ width: w, height, marginLeft: gap }} />
      </div>
    );
  }
  return (
    <div style={{ display: "flex", width, height, background: C.canvas }}>
      <Tile src={images[0]} style={{ width, height }} />
    </div>
  );
}

function Strip({ images }: { images: OgImage[] }) {
  // 2 columns x 3 rows, filling the right half edge to edge.
  const gap = 4;
  const w = (600 - gap) / 2;
  const h = (OG_HEIGHT - gap * 2) / 3;
  const cells = images.slice(0, 6);
  const cols = [0, 1].map((c) => cells.filter((_, i) => i % 2 === c));
  return (
    <div style={{ display: "flex", width: 600, height: OG_HEIGHT }}>
      {cols.map((col, ci) => (
        <div
          // biome-ignore lint/suspicious/noArrayIndexKey: static layout
          key={ci}
          style={{
            display: "flex",
            flexDirection: "column",
            width: w,
            marginLeft: ci ? gap : 0,
            // offset the second column for a quiet, staggered rhythm
            marginTop: ci ? 0 : 0,
          }}
        >
          {col.map((src, i) => (
            <Tile
              // biome-ignore lint/suspicious/noArrayIndexKey: static layout
              key={i}
              src={src}
              style={{ width: w, height: h, marginTop: i ? gap : 0 }}
            />
          ))}
        </div>
      ))}
    </div>
  );
}

function titleSizeFor(title: string) {
  if (title.length <= 24) return 56;
  if (title.length <= 44) return 46;
  return 38;
}

function Brand({
  logo,
  title,
  subtitle,
  images,
}: {
  logo: string;
  title: string;
  subtitle: string;
  images?: OgImage[];
}) {
  const hasStrip = !!images && images.length >= 2;
  const isHome = title === "Hack Club Photos";
  return (
    <div
      style={{
        display: "flex",
        width: OG_WIDTH,
        height: OG_HEIGHT,
        background: C.canvas,
      }}
    >
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          width: hasStrip ? 600 : OG_WIDTH,
          height: OG_HEIGHT,
          padding: hasStrip ? "64px 56px 64px 64px" : "72px 80px",
          alignItems: "flex-start",
        }}
      >
        <Wordmark logo={logo} width={isHome ? (hasStrip ? 480 : 640) : 280} />
        <div style={{ display: "flex", flexDirection: "column" }}>
          {!isHome ? (
            <div
              style={{
                ...clamp(2),
                fontSize: hasStrip ? 72 : 84,
                lineHeight: 1.04,
                letterSpacing: "-0.035em",
                color: C.ink,
                ...semibold(1.2),
              }}
            >
              {title}
            </div>
          ) : null}
          <div
            style={{
              ...clamp(2),
              marginTop: 20,
              fontSize: 28,
              lineHeight: 1.35,
              color: C.muted,
              maxWidth: hasStrip ? 480 : 800,
            }}
          >
            {subtitle}
          </div>
        </div>
        <div style={{ display: "flex", fontSize: 22, color: C.muted }}>
          photos.hackclub.com
        </div>
      </div>
      {hasStrip && images ? <Strip images={images} /> : null}
    </div>
  );
}

function Locked({
  logo,
  title,
  subtitle,
}: {
  logo: string;
  title: string;
  subtitle: string;
}) {
  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        width: OG_WIDTH,
        height: OG_HEIGHT,
        background: C.canvas,
      }}
    >
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          width: 168,
          height: 168,
          borderRadius: 84,
          background: C.surface,
          border: "2px solid #2a2a2e",
        }}
      >
        <svg
          width="84"
          height="84"
          viewBox="0 0 24 24"
          fill="none"
          stroke={C.ink}
          strokeWidth="1.6"
          strokeLinecap="round"
          strokeLinejoin="round"
          role="img"
        >
          <title>Locked</title>
          <rect x="5" y="11" width="14" height="10" rx="2" />
          <path d="M8 11V7a4 4 0 0 1 8 0v4" />
        </svg>
      </div>
      <div
        style={{
          display: "flex",
          marginTop: 40,
          fontSize: 64,
          color: C.ink,
          letterSpacing: "-0.03em",
          ...semibold(1.1),
        }}
      >
        {title}
      </div>
      <div
        style={{
          ...clamp(1),
          marginTop: 14,
          maxWidth: 900,
          fontSize: 30,
          color: C.muted,
        }}
      >
        {subtitle}
      </div>
      <div style={{ display: "flex", marginTop: 56 }}>
        <Wordmark logo={logo} width={220} />
      </div>
    </div>
  );
}

function renderScene(scene: OgScene, logo: string): ReactElement {
  if (scene.kind === "locked") {
    return <Locked logo={logo} title={scene.title} subtitle={scene.subtitle} />;
  }
  if (scene.kind === "photo") {
    return (
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          justifyContent: "flex-end",
          width: OG_WIDTH,
          height: OG_HEIGHT,
          background: C.canvas,
          position: "relative",
        }}
      >
        {/* biome-ignore lint/performance/noImgElement: rendered by satori */}
        <img
          src={scene.image}
          alt=""
          style={{
            position: "absolute",
            top: 0,
            left: 0,
            width: OG_WIDTH,
            height: OG_HEIGHT,
            objectFit: "cover",
          }}
        />
        <Bar
          logo={logo}
          title={scene.title}
          subtitle={scene.subtitle}
          height={104}
          titleSize={30}
          subtitleSize={22}
          lines={1}
        />
      </div>
    );
  }
  if (scene.kind === "mosaic" && scene.images.length > 0) {
    const barH = 156;
    return (
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          width: OG_WIDTH,
          height: OG_HEIGHT,
          background: C.canvas,
        }}
      >
        {mosaic(scene.images, OG_WIDTH, OG_HEIGHT - barH)}
        <Bar
          logo={logo}
          title={scene.title}
          subtitle={scene.subtitle}
          height={barH}
          titleSize={titleSizeFor(scene.title)}
          subtitleSize={26}
          lines={2}
        />
      </div>
    );
  }
  return (
    <Brand
      logo={logo}
      title={scene.title}
      subtitle={
        scene.kind === "brand" ? scene.subtitle : (scene.subtitle ?? "")
      }
      images={scene.kind === "brand" ? scene.images : undefined}
    />
  );
}

export async function renderOg(
  scene: OgScene,
  options: { cache?: "success" | "short" | "private" } = {},
) {
  const { font, logo } = await getAssets();
  const cacheKind = options.cache ?? "success";
  return new ImageResponse(renderScene(scene, logo), {
    width: OG_WIDTH,
    height: OG_HEIGHT,
    fonts: [{ name: "Geist", data: font, weight: 400, style: "normal" }],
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

export function brandScene(
  overrides: Partial<{
    title: string;
    subtitle: string;
    images: OgImage[];
  }> = {},
): OgScene {
  return {
    kind: "brand",
    title: overrides.title ?? "Hack Club Photos",
    subtitle: overrides.subtitle ?? BRAND_TAGLINE,
    images: overrides.images,
  };
}
