/**
 * "+" on a suggestion that can be added, "✓" on one already in the section.
 * With `onRemove`, pointing at the suggestion turns the tick into "✕", and
 * clicking the mark takes the item out again. It sits inside the suggestion's
 * own button, so it is a span; by keyboard the item's row has its own Remove.
 */
export function PickMark({ added, onRemove }: { added: boolean; onRemove?: () => void }) {
  if (!added) return <span aria-hidden="true">+</span>;
  return (
    <span
      className={`rxe-pick-tick${onRemove ? " is-removable" : ""}`}
      title={onRemove ? "Remove" : undefined}
      onClick={
        onRemove &&
        ((e) => {
          e.stopPropagation();
          // The second half of a double click on "+" must not undo the first.
          if (e.detail < 2) onRemove();
        })
      }
    >
      <span className="rxe-pick-on" aria-hidden="true">
        ✓
      </span>
      {onRemove && (
        <span className="rxe-pick-off" aria-hidden="true">
          ✕
        </span>
      )}
      <span className="sr-only">Already added: </span>
    </span>
  );
}
