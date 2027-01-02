import type { MapAlbum, MapPhoto } from "@/features/map/queries";

function element<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className: string,
  ...children: (Node | string)[]
) {
  const node = document.createElement(tag);
  node.className = className;
  node.append(...children);
  return node;
}

/** MapLibre owns the button's transform, so the spring lives one level in. */
function pin(label: string, ...children: Node[]) {
  const button = element(
    "button",
    "block cursor-pointer rounded-[10px] text-ink focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ink",
    element("span", "map-pin relative flex flex-col items-center", ...children),
  );
  button.type = "button";
  button.ariaLabel = label;
  return button;
}

function print(src: string, size: number) {
  const image = element("img", "map-print block object-cover");
  image.src = src;
  image.alt = "";
  image.decoding = "async";
  image.draggable = false;
  image.style.width = `${size}px`;
  image.style.height = `${size}px`;
  return image;
}

const PLAY =
  '<svg width="11" height="11" fill="#1a1718" viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5v14l11-7z"/></svg>';

export function photoPin({ src, isVideo }: MapPhoto) {
  const picture = print(src, 50);
  if (!isVideo) return pin("Open photo", picture);
  const badge = element(
    "span",
    "absolute -bottom-1 -right-1 flex size-5 items-center justify-center rounded-full bg-ink",
  );
  badge.innerHTML = PLAY;
  return pin("Open video", picture, badge);
}

/** A little hand of prints that fans out when you point at it. */
function hand(sources: string[], count: number) {
  const prints = sources.slice(0, 3).map((src, index, { length }) => {
    const side = index - (length - 1) / 2;
    const picture = print(src, 48);
    picture.classList.add("absolute", "top-1");
    picture.style.left = `${12 + side * 12}px`;
    const turns = {
      "--r": `${side * 6}deg`,
      "--hr": `${side * 10}deg`,
      "--hx": `${side * 30}px`,
      "--hy": `${Math.abs(side) * 5 - 10}px`,
    };
    for (const [name, value] of Object.entries(turns)) {
      picture.style.setProperty(name, value);
    }
    return picture;
  });
  return element(
    "span",
    "relative block h-14 w-18",
    ...prints,
    element(
      "span",
      "absolute -bottom-1 right-0 rounded-full bg-canvas px-1.5 text-xs font-semibold leading-[1.6] text-ink",
      String(count),
    ),
  );
}

export const pilePin = (sources: string[], count: number, what: string) =>
  pin(`Zoom into ${count} ${what}`, hand(sources, count));

export const albumPin = ({ name, photoCount, photos }: MapAlbum) =>
  pin(
    `${name}, ${photoCount} photos`,
    hand(
      photos.map((photo) => photo.src),
      photoCount,
    ),
    element(
      "span",
      "relative mt-1.5 w-max max-w-52 truncate rounded-full bg-canvas px-2.5 text-[13px] font-semibold leading-[1.7] text-ink",
      name,
    ),
  );

/** The print on top: that's the one a photo comes out of. */
export const topPrint = (pin: Element | null | undefined) =>
  [...(pin?.querySelectorAll<HTMLElement>(".map-print") ?? [])].at(-1) ?? null;
