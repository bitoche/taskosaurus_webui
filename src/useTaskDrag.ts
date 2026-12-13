import { DragEvent, useRef, useState } from 'react';
import { Task } from './types';

export function useTaskDrag(move: (id: number, date: string) => boolean) {
  const [task, setTask] = useState<Task | null>(null);
  const [hovered, setHovered] = useState<string | null>(null);
  const dragged = useRef<Task | null>(null);

  function end() {
    dragged.current = null;
    setTask(null);
    setHovered(null);
  }

  function start(event: DragEvent, item: Task) {
    event.dataTransfer.setData('text/plain', String(item.task_id));
    event.dataTransfer.effectAllowed = 'move';
    dragged.current = item;
    setTask(item);
  }

  function target(date: string, area: string, afterMove?: () => void) {
    const key = `${area}:${date}`;
    const accepts = (item: Task | null) => item !== null && (item.due_date ?? '') !== date;
    function over(event: DragEvent) {
      if (!accepts(dragged.current)) return;
      event.preventDefault();
      event.dataTransfer.dropEffect = 'move';
      setHovered(key);
    }

    return {
      active: accepts(task),
      hovered: hovered === key,
      handlers: {
        onDragEnter: over,
        onDragOver: over,
        onDragLeave(event: DragEvent) {
          if (!(event.relatedTarget instanceof Node) || !event.currentTarget.contains(event.relatedTarget)) {
            setHovered(current => current === key ? null : current);
          }
        },
        onDrop(event: DragEvent) {
          const item = dragged.current;
          if (!item || !accepts(item)) return;
          event.preventDefault();
          end();
          if (move(item.task_id, date)) afterMove?.();
        },
      },
    };
  }

  return { task, start, end, target };
}
