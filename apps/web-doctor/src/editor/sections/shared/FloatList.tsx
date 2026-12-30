import { useRef, type HTMLAttributes, type RefObject } from "react";
import { useFloat } from "./useFloat";

/** A list under its input, in the browser's top layer, so the scrolling panel does not cut it off. */
export function FloatList({ anchor, className = "", ...rest }: HTMLAttributes<HTMLUListElement> & { anchor: RefObject<HTMLElement | null> }) {
  const ref = useRef<HTMLUListElement>(null);
  useFloat(ref, anchor);
  // mousedown must not take the focus from the input: its blur closes the list.
  return <ul ref={ref} {...{ popover: "manual" }} role="listbox" className={`rxe-suggest rxe-float ${className}`} onMouseDown={(e) => e.preventDefault()} {...rest} />;
}
