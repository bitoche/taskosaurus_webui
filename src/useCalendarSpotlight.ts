import { useEffect, useRef } from 'react';

export function useCalendarSpotlight(week: string, enabled: boolean) {
  const frame = useRef<HTMLDivElement>(null);
  const pointer = useRef<{ x: number; y: number } | null>(null);

  useEffect(() => {
    const calendar = frame.current;
    if (!calendar || !enabled) return;
    let update = 0;

    const schedule = () => {
      if (update) return;
      update = requestAnimationFrame(() => {
        update = 0;
        const point = pointer.current;
        if (point) {
          const bounds = calendar.getBoundingClientRect();
          calendar.style.setProperty('--spotlight-x', `${point.x - bounds.left}px`);
          calendar.style.setProperty('--spotlight-y', `${point.y - bounds.top}px`);
        }
        calendar.style.setProperty('--spotlight-visible', point ? '1' : '0');
      });
    };

    function move(event: MouseEvent) {
      if (event instanceof PointerEvent && event.pointerType === 'touch') return;
      pointer.current = { x: event.clientX, y: event.clientY };
      schedule();
    }

    function hide() {
      pointer.current = null;
      schedule();
    }

    function leaveWindow(event: PointerEvent) {
      if (event.relatedTarget === null) hide();
    }

    window.addEventListener('pointermove', move, { passive: true });
    window.addEventListener('dragover', move, { passive: true });
    window.addEventListener('pointerout', leaveWindow);
    window.addEventListener('blur', hide);
    window.addEventListener('scroll', schedule, { passive: true, capture: true });
    window.addEventListener('resize', schedule);
    schedule();
    return () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('dragover', move);
      window.removeEventListener('pointerout', leaveWindow);
      window.removeEventListener('blur', hide);
      window.removeEventListener('scroll', schedule, true);
      window.removeEventListener('resize', schedule);
      cancelAnimationFrame(update);
    };
  }, [week, enabled]);

  return frame;
}
