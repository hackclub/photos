/** Banner image behind a page header, fading out so the title stays readable. */
export function BannerBackdrop({ url }: { url: string }) {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 -z-10 overflow-hidden"
    >
      {/* biome-ignore lint/performance/noImgElement: signed media route */}
      <img
        src={url}
        alt=""
        decoding="async"
        className="h-full w-full object-cover object-center"
      />
      <div className="absolute inset-0 bg-[linear-gradient(90deg,var(--color-canvas)_0%,var(--color-canvas)_30%,transparent_85%)]" />
      <div className="absolute inset-x-0 bottom-0 h-8 bg-linear-to-b from-transparent to-canvas" />
    </div>
  );
}
