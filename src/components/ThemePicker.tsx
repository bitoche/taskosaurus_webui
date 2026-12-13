import { useEffect, useRef } from 'react';
import { Check, ChevronDown } from 'lucide-react';
import { Theme } from '../themes';

export function ThemeSwatch({ theme }: { theme: Theme }) {
  const { background, surface, text, accent } = theme.colors;
  return <span className="theme-sample" aria-hidden="true" style={{ backgroundColor: background, color: text }}>
    <span style={{ backgroundColor: surface }}>Аа</span>
    <i style={{ backgroundColor: accent }} />
  </span>;
}

export default function ThemePicker({ active, options, onSelect, busy = false, error, onRetry, className }: {
  active: Theme;
  options: Theme[];
  onSelect: (id: string) => boolean | Promise<boolean>;
  busy?: boolean;
  error?: string;
  onRetry?: () => void;
  className?: string;
}) {
  const menu = useRef<HTMLDetailsElement>(null);
  const trigger = useRef<HTMLElement>(null);

  function close(restoreFocus: boolean) {
    if (!menu.current?.open) return;
    menu.current.open = false;
    if (restoreFocus) trigger.current?.focus();
  }

  useEffect(() => {
    function dismiss(event: PointerEvent) {
      if (event.target instanceof Node && !menu.current?.contains(event.target)) close(false);
    }
    document.addEventListener('pointerdown', dismiss);
    return () => document.removeEventListener('pointerdown', dismiss);
  }, []);

  return (
    <details ref={menu} className={`theme-picker ${className ?? ''}`} onBlur={event => {
      if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) close(false);
    }} onKeyDown={event => {
      if (event.key !== 'Escape' || !event.currentTarget.open) return;
      event.preventDefault();
      event.stopPropagation();
      close(true);
    }}>
      <summary ref={trigger} aria-label={`Тема оформления: ${active.name}`} title={active.name}>
        <ThemeSwatch theme={active} /><ChevronDown aria-hidden="true" />
      </summary>
      <div className="theme-picker-menu" role="group" aria-label="Выбор темы">
        {options.map(theme => (
          <button key={theme.id} type="button" className="theme-picker-option" aria-pressed={theme.id === active.id}
            aria-disabled={busy} onClick={async () => {
              if (!busy && (theme.id === active.id || await onSelect(theme.id))) close(true);
            }}>
            <ThemeSwatch theme={theme} />
            <span>{theme.name}</span>
            {theme.id === active.id && <Check aria-hidden="true" />}
          </button>
        ))}
        {busy && <p className="theme-picker-status" role="status">{options.length ? 'Сохраняем тему' : 'Загружаем темы'}</p>}
        {error && <div className="theme-picker-status" role="alert">
          <p>{error}</p>
          {onRetry && <button className="control-btn" type="button" onClick={onRetry}>Повторить</button>}
        </div>}
      </div>
    </details>
  );
}
