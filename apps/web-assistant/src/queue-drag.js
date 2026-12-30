/**
 * Dragging waiting patients to another place in the queue table. The grip works
 * with a mouse, a finger, and the arrow keys. The serial number stays with the
 * patient; only the calling order changes.
 */
export function dragQueue(body, { onOrder, onEnd }) {
  let held = null;
  const waiting = () => [...body.querySelectorAll("tr[data-waiting]")];
  const order = () => waiting().map((tr) => tr.dataset.waiting);

  /** Moves the neighbours, never the held row: a finger loses a row that leaves the page. */
  const step = (tr, dir) => {
    const rows = waiting();
    const other = rows[rows.indexOf(tr) + dir];
    if (!other) return false;
    if (dir < 0) tr.after(other);
    else tr.before(other);
    return true;
  };

  body.addEventListener("pointerdown", (e) => {
    const grip = e.target.closest("[data-grip]");
    if (!grip || e.button || held) return;
    e.preventDefault();
    grip.focus();
    const tr = grip.closest("tr");
    const before = order().join();
    held = tr;
    tr.classList.add("is-held");

    const move = (ev) => {
      if (ev.pointerId !== e.pointerId) return;
      if (ev.clientY < 60) window.scrollBy(0, -14);
      else if (ev.clientY > window.innerHeight - 60) window.scrollBy(0, 14);
      for (;;) {
        const rows = waiting();
        const at = rows.indexOf(tr);
        const mid = (r) => r.getBoundingClientRect().top + r.offsetHeight / 2;
        if (rows[at - 1] && ev.clientY < mid(rows[at - 1])) step(tr, -1);
        else if (rows[at + 1] && ev.clientY > mid(rows[at + 1])) step(tr, 1);
        else break;
      }
    };
    const end = (ev) => {
      if (ev.pointerId !== e.pointerId) return;
      document.removeEventListener("pointermove", move);
      document.removeEventListener("pointerup", end);
      document.removeEventListener("pointercancel", end);
      tr.classList.remove("is-held");
      held = null;
      if (ev.type === "pointerup" && order().join() !== before) onOrder(order());
      else onEnd();
    };
    document.addEventListener("pointermove", move);
    document.addEventListener("pointerup", end);
    document.addEventListener("pointercancel", end);
  });

  body.addEventListener("keydown", (e) => {
    const grip = e.target.closest?.("[data-grip]");
    const dir = { ArrowUp: -1, ArrowDown: 1 }[e.key];
    if (!grip || !dir || held) return;
    e.preventDefault();
    const tr = grip.closest("tr");
    if (step(tr, dir)) onOrder(order());
  });

  /** True while a row is held: the table is not redrawn under it. */
  return { busy: () => !!held };
}
