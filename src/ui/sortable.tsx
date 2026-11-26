// Drag-to-reorder for section tabs and pages (mouse, touch press-and-hold, and keyboard).
import type { ReactNode } from "react";
import {
  DndContext, KeyboardSensor, PointerSensor, TouchSensor, closestCenter, useSensor, useSensors, type DragEndEvent
} from "@dnd-kit/core";
import {
  SortableContext, arrayMove, horizontalListSortingStrategy, rectSortingStrategy, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { reorder } from "../lib/store";

/** A list whose items can be dragged into a new order. `ids` is the current order; dropping saves the new one. */
export function SortableList({ ids, axis, disabled, children, onReorder }: { ids: string[]; axis: "x" | "y" | "grid"; disabled?: boolean; children: ReactNode; onReorder?: (ids: string[]) => void }) {
  const sensors = useSensors(
    // A small move before dragging starts, so clicks and taps still work.
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    // On touch screens: press and hold, then drag. A normal swipe still scrolls.
    useSensor(TouchSensor, { activationConstraint: { delay: 250, tolerance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );
  const onDragEnd = (e: DragEndEvent) => {
    if (!e.over || e.active.id === e.over.id) return;
    const from = ids.indexOf(String(e.active.id)), to = ids.indexOf(String(e.over.id));
    if (from < 0 || to < 0) return;
    const next = arrayMove(ids, from, to);
    if (onReorder) onReorder(next); else void reorder(next);
  };
  return (
    <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
      <SortableContext items={ids} strategy={axis === "x" ? horizontalListSortingStrategy : axis === "grid" ? rectSortingStrategy : verticalListSortingStrategy} disabled={disabled}>
        {children}
      </SortableContext>
    </DndContext>
  );
}

/** Wraps one draggable item. Renders `children(props)` so the item keeps its own element (button, row…). */
export function Sortable({ id, children }: { id: string; children: (p: { ref: (el: HTMLElement | null) => void; style: React.CSSProperties; dragProps: Record<string, unknown>; dragging: boolean }) => ReactNode }) {
  const { setNodeRef, attributes, listeners, transform, transition, isDragging } = useSortable({ id });
  const { role: _r, tabIndex: _t, ...attrs } = attributes; // keep the element's own role and focus order
  void _r; void _t;
  return <>{children({
    ref: setNodeRef,
    style: { transform: CSS.Translate.toString(transform), transition, zIndex: isDragging ? 5 : undefined, position: "relative" },
    dragProps: { ...attrs, ...listeners },
    dragging: isDragging
  })}</>;
}

/** Move one item a step within its siblings (for menus and keyboard users). */
export function moveBy(ids: string[], id: string, step: number) {
  const i = ids.indexOf(id), j = i + step;
  if (i < 0 || j < 0 || j >= ids.length) return;
  void reorder(arrayMove(ids, i, j));
}
