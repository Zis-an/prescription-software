import { useEffect, useRef, useState } from "react";

/** A small menu under or over its button: Esc and a press outside close it; the button gets the focus back on Esc. */
export function usePopMenu() {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      const t = e.target;
      // Questions asked from the menu ("Close the chamber day?") are part of it.
      if (t instanceof Element && (root.current?.contains(t) || t.closest(".cos-dialog-root"))) return;
      setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || document.querySelector(".cos-dialog-root")) return;
      e.stopImmediatePropagation();
      setOpen(false);
      root.current?.querySelector<HTMLElement>("[aria-haspopup]")?.focus();
    };
    document.addEventListener("pointerdown", onDown, true);
    window.addEventListener("keydown", onKey, true);
    return () => {
      document.removeEventListener("pointerdown", onDown, true);
      window.removeEventListener("keydown", onKey, true);
    };
  }, [open]);
  return { open, setOpen, root };
}
