import { IconArrowLeft } from "@tabler/icons-react";
import Link from "next/link";

const MODES = [
  {
    href: "/sign/random",
    title: "Slideshow",
    text: "Shuffles through every photo you can see.",
  },
  {
    href: "/sign/feed",
    title: "Live feed",
    text: "Shows new photos the moment they're uploaded.",
  },
];

export default function SignPage() {
  return (
    <div className="mx-auto flex min-h-dvh max-w-4xl flex-col justify-center gap-6 p-6">
      <Link
        prefetch={false}
        href="/"
        className="inline-flex items-center gap-1.5 self-start text-[15px] font-bold text-ink-2 hover:text-ink"
      >
        <IconArrowLeft size={18} stroke={3} />
        Back to photos
      </Link>
      <h1 className="lettering text-3xl leading-tight text-ink">
        Photos on a big screen
      </h1>
      <div className="grid gap-4 sm:grid-cols-2">
        {MODES.map((mode) => (
          <Link
            key={mode.href}
            prefetch={false}
            href={mode.href}
            className="rounded-panel bg-surface px-6 py-6 text-ink transition-colors hover:bg-raised"
          >
            <span className="lettering block text-2xl leading-tight">
              {mode.title}
            </span>
            <span className="mt-1 block text-[15px] text-ink-2">
              {mode.text}
            </span>
          </Link>
        ))}
      </div>
    </div>
  );
}
