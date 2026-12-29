/** Heidi, running. A GIF can't be paused, so with reduced motion she stands. */
export function Heidi(props: {
  width: number;
  height: number;
  className?: string;
  loading?: "lazy";
}) {
  return (
    <picture className="contents">
      <source
        media="(prefers-reduced-motion: reduce)"
        srcSet="/heidi-still.webp"
      />
      <img src="/heidi-run-optimized.gif" alt="" {...props} />
    </picture>
  );
}
