import { useLayoutEffect, type RefObject } from "react";

const GAP = 4;

/**
 * Keeps `ref` in the browser's top layer beside its anchor: under it, or above
 * when there is no room. `fit` makes it at least as wide as the anchor.
 */
export function useFloat(ref: RefObject<HTMLElement | null>, anchor: RefObject<HTMLElement | null>, { fit = true, alignRight = false } = {}) {
  // Every render: typing changes how tall the list is.
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (el.showPopover && !el.matches(":popover-open")) el.showPopover();
    const place = () => {
      const a = anchor.current?.getBoundingClientRect();
      if (!a) return;
      if (fit) el.style.minWidth = `${a.width}px`;
      const { offsetHeight: h, offsetWidth: w } = el;
      const up = a.bottom + GAP + h > window.innerHeight && a.top - GAP - h > 0;
      const top = up ? a.top - GAP - h : a.bottom + GAP;
      // A menu with no room on either side covers its button; a list must not cover its input.
      el.style.top = `${fit ? top : Math.max(GAP, Math.min(top, window.innerHeight - h - GAP))}px`;
      el.style.left = `${Math.max(GAP, Math.min(alignRight ? a.right - w : a.left, window.innerWidth - w - GAP))}px`;
    };
    place();
    // Its own content may change height without its parent rendering again.
    const size = new ResizeObserver(place);
    size.observe(el);
    window.addEventListener("scroll", place, true);
    window.addEventListener("resize", place);
    return () => {
      size.disconnect();
      window.removeEventListener("scroll", place, true);
      window.removeEventListener("resize", place);
    };
  });
}
