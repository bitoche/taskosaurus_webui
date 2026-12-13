import { useEffect, useId, useRef } from 'react';
import { Check, ChevronDown } from 'lucide-react';
import { TaskPriority, TaskTag } from '../types';

type Label = { id: number; name: string; color: string };

export function priorityLabel(priority: TaskPriority): Label {
  return { id: priority.priority_id, name: priority.priority_name, color: priority.priority_color };
}

export function tagLabel(tag: TaskTag): Label {
  return { id: tag.task_tag_id, name: tag.tag_text, color: tag.tag_color };
}

export function ColorLabel({ name, color }: Pick<Label, 'name' | 'color'>) {
  return <span className="color-label"><i aria-hidden="true" style={{ backgroundColor: color }} /><span>{name}</span></span>;
}

export function ColorChoice({ label, empty, items, value, onChange }: {
  label: string;
  empty: string;
  items: Label[];
  value: number | null;
  onChange: (id: number | null) => void;
}) {
  const labelId = useId();
  const valueId = useId();
  const menu = useRef<HTMLDetailsElement>(null);
  const trigger = useRef<HTMLElement>(null);
  const selected = items.find(item => item.id === value);
  const options = [{ id: null, name: empty, color: '' }, ...items];

  useEffect(() => {
    function dismiss(event: PointerEvent) {
      if (menu.current?.open && event.target instanceof Node && !menu.current.contains(event.target)) {
        menu.current.open = false;
      }
    }
    document.addEventListener('pointerdown', dismiss);
    return () => document.removeEventListener('pointerdown', dismiss);
  }, []);

  return (
    <details ref={menu} className="color-choice" onBlur={event => {
      if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) event.currentTarget.open = false;
    }} onKeyDown={event => {
      if (event.key === 'Escape' && event.currentTarget.open) {
        event.preventDefault();
        event.stopPropagation();
        event.currentTarget.open = false;
        trigger.current?.focus();
      }
    }}>
      <summary ref={trigger} aria-labelledby={`${labelId} ${valueId}`}>
        <span className="sr-only" id={labelId}>{label}</span>
        <span id={valueId}>{selected ? <ColorLabel {...selected} /> : empty}</span>
        <ChevronDown aria-hidden="true" />
      </summary>
      <div className="color-choices" role="group" aria-labelledby={labelId}>
        {options.map(item => (
          <button key={item.id ?? 'empty'} type="button" aria-pressed={item.id === (selected?.id ?? null)} onClick={() => {
            if (menu.current) menu.current.open = false;
            trigger.current?.focus();
            onChange(item.id);
          }}>
            {item.color ? <ColorLabel {...item} /> : <span>{item.name}</span>}
            {item.id === (selected?.id ?? null) && <Check aria-hidden="true" />}
          </button>
        ))}
      </div>
    </details>
  );
}
