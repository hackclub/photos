/** Navigation is synchronous and independent of animation or React render timing. */
export function createLightboxNavigation(initialId: string) {
  let requestedId = initialId;
  return {
    sync(id: string) {
      requestedId = id;
    },
    move(items: readonly { id: string }[], delta: number): string | null {
      const index = items.findIndex((item) => item.id === requestedId);
      if (index < 0) return null;
      const target = items[index + delta];
      if (!target) return null;
      requestedId = target.id;
      return requestedId;
    },
  };
}

/** Frame-rate-independent ease-out, continuously retargeted from its real position. */
export function stepLightboxPosition(
  position: number,
  target: number,
  elapsed: number,
) {
  const next = target + (position - target) * Math.exp(-elapsed / 55);
  return Math.abs(next - target) < 0.001 ? target : next;
}

/** Mount only the moving viewport and the destination's immediate neighbours. */
export function visibleLightboxIndices(
  position: number,
  target: number,
  count: number,
) {
  return [
    ...new Set([
      Math.floor(position) - 1,
      Math.floor(position),
      Math.ceil(position),
      Math.ceil(position) + 1,
      target - 1,
      target,
      target + 1,
    ]),
  ].filter((index) => index >= 0 && index < count);
}
