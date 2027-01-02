/** Saves what is typed in a box that saves on blur, before a key or an outside click takes the box away. */
export function commitFocused() {
  const el = document.activeElement;
  if (el instanceof HTMLElement && el.hasAttribute("data-save-on-blur")) el.blur();
}
