import { closestCenter, DndContext, KeyboardSensor, PointerSensor, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import { rectSortingStrategy, SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { createContext, useContext, type CSSProperties, type HTMLAttributes, type ReactNode } from "react";

/** A list whose rows (`SortableRow`) are dragged by their grip: mouse, finger, or Space and the arrow keys. */
export function SortableList({
  ids,
  onMove,
  disabled,
  wrap,
  children,
}: {
  ids: string[];
  onMove: (from: number, to: number) => void;
  disabled?: boolean;
  /** Items flow over several lines (chips) instead of one under another. */
  wrap?: boolean;
  children: ReactNode;
}) {
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 4 } }), useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }));
  const end = ({ active, over }: DragEndEvent) => {
    const from = ids.indexOf(String(active.id));
    const to = over ? ids.indexOf(String(over.id)) : -1;
    if (from >= 0 && to >= 0 && from !== to) onMove(from, to);
  };
  return (
    <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={end}>
      <SortableContext items={ids} strategy={wrap ? rectSortingStrategy : verticalListSortingStrategy} disabled={disabled || ids.length < 2}>
        {children}
      </SortableContext>
    </DndContext>
  );
}

const Grip = createContext<ReactNode>(null);

/** The grip of the row this is in; nothing when the row cannot move. */
export function RowGrip() {
  return useContext(Grip);
}

/** One row. Its content says where the grip goes with `<RowGrip />`. */
export function SortableRow({
  id,
  name,
  as: Tag = "li",
  className = "",
  children,
  ...rest
}: { id: string; /** What the grip says it moves. */ name: string; as?: "li" | "div" | "span" } & HTMLAttributes<HTMLElement>) {
  const s = useSortable({ id });
  const t = s.transform;
  const style: CSSProperties = { transform: t ? `translate3d(${Math.round(t.x)}px, ${Math.round(t.y)}px, 0)` : undefined, transition: s.transition };
  const still = s.attributes["aria-disabled"];
  const grip = still ? null : (
    <button type="button" className="drag-grip" ref={s.setActivatorNodeRef} {...s.attributes} {...s.listeners} aria-label={`Move ${name}`} title="Drag to reorder">
      <GripDots />
    </button>
  );
  return (
    <Tag ref={s.setNodeRef as never} {...rest} className={`${className}${s.isDragging ? " is-dragging" : ""}`} style={style}>
      <Grip.Provider value={grip}>{children}</Grip.Provider>
    </Tag>
  );
}

export const GripDots = () => (
  <svg viewBox="0 0 10 16" width="10" height="16" aria-hidden="true" fill="currentColor">
    {[3, 8, 13].flatMap((y) => [2.5, 7.5].map((x) => <circle key={`${x}${y}`} cx={x} cy={y} r="1.3" />))}
  </svg>
);
