const hueFor = (seed: string) => {
  let hash = 0;
  for (const char of seed) hash = (hash * 31 + char.charCodeAt(0)) % 360;
  return hash;
};

/**
 * Banner behind a page header, fading out so the title stays readable. Without
 * an image it falls back to a soft gradient, tinted per page, so every album
 * and folder still has a header with some character.
 */
export function BannerBackdrop({
  url,
  seed = "",
}: {
  url?: string | null;
  seed?: string;
}) {
  const hue = hueFor(seed);
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 -z-10 overflow-hidden"
    >
      {url ? (
        // biome-ignore lint/performance/noImgElement: signed media route
        <img
          src={url}
          alt=""
          decoding="async"
          className="h-full w-full object-cover object-center"
        />
      ) : (
        <div
          className="h-full w-full"
          style={{
            background: `radial-gradient(60% 140% at 85% 0%, hsl(${hue} 55% 34% / 0.8), transparent 70%), radial-gradient(50% 120% at 100% 100%, hsl(${(hue + 50) % 360} 50% 28% / 0.65), transparent 70%), var(--color-surface)`,
          }}
        />
      )}
      <div className="absolute inset-0 bg-[linear-gradient(90deg,var(--color-canvas)_0%,var(--color-canvas)_30%,transparent_85%)]" />
      <div className="absolute inset-x-0 bottom-0 h-8 bg-linear-to-b from-transparent to-canvas" />
    </div>
  );
}
