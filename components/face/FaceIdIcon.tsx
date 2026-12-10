"use client";

/**
 * Face ID-style mark. The glyph does what Apple's does: shakes "no", nods
 * "yes", blinks, winks and grins, inside bold rounded scan brackets.
 */
export function FaceIdIcon({
  className = "h-28 w-28",
}: {
  className?: string;
}) {
  return (
    <div
      className={`relative mx-auto text-ink ${className}`}
      aria-hidden="true"
    >
      <style>{`
        .fid-a { transform-box: fill-box; transform-origin: center }
        @keyframes fid-corners { 0%,100% { transform: scale(1) } 50% { transform: scale(1.05) } }
        @keyframes fid-sweep { 0%,100% { transform: translateY(-6px); opacity: 0 } 6% { opacity: 1 } 30% { transform: translateY(72px); opacity: 1 } 36% { opacity: 0 } }
        @keyframes fid-head { 0%,12%,100% { transform: translate(0,0) scaleX(1) } 15% { transform: translate(-4px,0) scaleX(.9) } 19% { transform: translate(4px,0) scaleX(.9) } 23% { transform: translate(-3px,0) scaleX(.93) } 27% { transform: translate(0,0) scaleX(1) } 32% { transform: translate(0,4px) } 37% { transform: translate(0,-3px) } 42% { transform: translate(0,3px) } 47% { transform: translate(0,0) } 80% { transform: translate(0,0) rotate(0) } 84%,92% { transform: rotate(-6deg) } 96% { transform: rotate(0) } }
        @keyframes fid-blink { 0%,6%,10%,66%,70%,100% { transform: scaleY(1) } 8%,68% { transform: scaleY(.1) } }
        @keyframes fid-wink { 0%,52%,64%,100% { transform: scaleY(1) } 55%,61% { transform: scaleY(.1) } }
        @keyframes fid-eyes-wide { 0%,74%,92%,100% { transform: scaleY(1) } 78%,88% { transform: scaleY(1.3) } }
        @keyframes fid-m-smile { 0%,50% { opacity: 1 } 52%,98% { opacity: 0 } 100% { opacity: 1 } }
        @keyframes fid-m-grin { 0%,51% { opacity: 0 } 54%,66% { opacity: 1 } 68%,100% { opacity: 0 } }
        @keyframes fid-m-o { 0%,73% { opacity: 0 } 76%,88% { opacity: 1 } 90%,100% { opacity: 0 } }
        @keyframes fid-m-smirk { 0%,91% { opacity: 0 } 93%,97% { opacity: 1 } 99%,100% { opacity: 0 } }
        @media (prefers-reduced-motion: reduce) { .fid-x { animation: none !important } }
      `}</style>
      <svg
        viewBox="0 0 120 120"
        className="h-full w-full"
        fill="none"
        stroke="currentColor"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <title>Face scan</title>
        <defs>
          <linearGradient id="fid-band" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="currentColor" stopOpacity="0" />
            <stop offset="0.5" stopColor="currentColor" stopOpacity="0.4" />
            <stop offset="1" stopColor="currentColor" stopOpacity="0" />
          </linearGradient>
        </defs>
        <g
          className="fid-a fid-x"
          strokeWidth="7"
          style={{ animation: "fid-corners 3s ease-in-out infinite" }}
        >
          <path d="M10 38V26a16 16 0 0 1 16-16h12" />
          <path d="M82 10h12a16 16 0 0 1 16 16v12" />
          <path d="M110 82v12a16 16 0 0 1-16 16H82" />
          <path d="M38 110H26a16 16 0 0 1-16-16V82" />
        </g>

        <g
          className="fid-a fid-x"
          strokeWidth="6.5"
          style={{ animation: "fid-head 9s ease-in-out infinite" }}
        >
          <g
            className="fid-a fid-x"
            style={{ animation: "fid-blink 9s ease-in-out infinite" }}
          >
            <g
              className="fid-a fid-x"
              style={{ animation: "fid-eyes-wide 9s ease-in-out infinite" }}
            >
              <path className="fid-a" d="M44 42v12" />
              <path
                className="fid-a fid-x"
                d="M76 42v12"
                style={{ animation: "fid-wink 9s ease-in-out infinite" }}
              />
            </g>
          </g>
          <path d="M60 45v17q0 5-6 5" />
          <path
            className="fid-x"
            d="M44 77q16 13 32 0"
            style={{ animation: "fid-m-smile 9s ease-in-out infinite" }}
          />
          <path
            className="fid-x"
            opacity="0"
            d="M42 75h36q-1 17-18 17t-18-17z"
            style={{ animation: "fid-m-grin 9s ease-in-out infinite" }}
          />
          <ellipse
            className="fid-x"
            opacity="0"
            cx="60"
            cy="82"
            rx="6"
            ry="8"
            style={{ animation: "fid-m-o 9s ease-in-out infinite" }}
          />
          <path
            className="fid-x"
            opacity="0"
            d="M46 82q14 6 30-7"
            style={{ animation: "fid-m-smirk 9s ease-in-out infinite" }}
          />
        </g>

        <rect
          className="fid-x"
          x="20"
          y="18"
          width="80"
          height="22"
          rx="11"
          fill="url(#fid-band)"
          stroke="none"
          style={{ animation: "fid-sweep 9s ease-in-out infinite" }}
        />
      </svg>
    </div>
  );
}
