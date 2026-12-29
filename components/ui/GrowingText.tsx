"use client";

import { type ComponentProps, useLayoutEffect, useRef } from "react";
import { cn } from "@/lib/cn";

/** A text box that's always as tall as what's in it, so it never scrolls. */
export function GrowingText(props: ComponentProps<"textarea">) {
  const box = useRef<HTMLTextAreaElement>(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: measures the text
  useLayoutEffect(() => {
    const node = box.current;
    // Newer browsers do this by themselves, without measuring anything.
    if (!node || CSS.supports("field-sizing", "content")) return;
    const fit = () => {
      node.style.height = "auto";
      node.style.height = `${node.scrollHeight}px`;
      // Only when it has a max height and hit it.
      node.style.overflowY =
        node.scrollHeight > node.clientHeight + 1 ? "auto" : "hidden";
    };
    fit();
    let width = node.clientWidth;
    const watch = new ResizeObserver(() => {
      if (node.clientWidth === width) return;
      width = node.clientWidth;
      fit();
    });
    watch.observe(node);
    // The handwriting is wider or narrower than the font before it.
    void document.fonts?.ready.then(fit);
    return () => watch.disconnect();
  }, [props.value, props.placeholder]);
  return (
    <textarea
      rows={1}
      {...props}
      ref={box}
      className={cn("[field-sizing:content]", props.className)}
    />
  );
}
