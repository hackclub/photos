const COLORS = ["#f8f4e3", "#f1c40f", "#5bc0de", "#33d6a6", "#ff8c37"];

/** What you hold. Each has its hole near the top, where the nail goes. */
const HEADS = [
  <>
    <circle cx="50" cy="42" r="29" />
    <circle cx="50" cy="42" r="14" className="key-hole" />
  </>,
  <>
    <path d="M50 74C36 66 19 54 19 36c0-20 23-26 31-11 8-15 31-9 31 11 0 18-17 30-31 38z" />
    <path
      d="M50 57c-8-5-16-12-16-20 0-9 11-11 16-3 5-8 16-6 16 3 0 8-8 15-16 20z"
      className="key-hole"
    />
  </>,
  <>
    <circle cx="50" cy="29" r="17" />
    <circle cx="33" cy="54" r="17" />
    <circle cx="67" cy="54" r="17" />
    <circle cx="50" cy="29" r="7.5" className="key-hole" />
    <circle cx="33" cy="54" r="7.5" className="key-hole" />
    <circle cx="67" cy="54" r="7.5" className="key-hole" />
  </>,
  <>
    <rect
      x="28"
      y="20"
      width="44"
      height="44"
      rx="11"
      transform="rotate(45 50 42)"
    />
    <rect
      x="40"
      y="32"
      width="20"
      height="20"
      rx="4"
      transform="rotate(45 50 42)"
      className="key-hole"
    />
  </>,
];

/** What goes in the lock. */
const TEETH = [
  "M54 112h24v11H54zM54 130h17v11H54z",
  "M54 109h25v32H69v-10h-5v10H54z",
  "M54 108h22v8H63v5h9v8h-9v5h13v8H54z",
  "M54 109h23v13h-8v6h8v13H54z",
];

/** Every key is a different one, picked by its id. */
export function HangingKey({ id }: { id: string }) {
  let seed = 7;
  for (const letter of id) seed = (seed * 31 + letter.charCodeAt(0)) >>> 0;
  return (
    <svg
      viewBox="0 0 100 152"
      aria-hidden="true"
      className="key h-36 overflow-visible"
    >
      <g
        className="key-swing"
        style={{ animationDelay: `${seed % 200}ms` }}
        fill={COLORS[seed % COLORS.length]}
      >
        {HEADS[(seed >>> 5) % HEADS.length]}
        <rect x="44" y="66" width="12" height="80" rx="5" />
        <rect x="38" y="74" width="24" height="9" rx="4" />
        <path
          d={TEETH[(seed >>> 9) % TEETH.length]}
          stroke="currentColor"
          strokeWidth="3"
          strokeLinejoin="round"
          style={{ color: COLORS[seed % COLORS.length] }}
        />
      </g>
      <circle cx="50" cy="28" r="4.5" className="key-nail" />
    </svg>
  );
}
