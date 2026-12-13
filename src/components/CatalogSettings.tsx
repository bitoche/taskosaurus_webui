import { FormEvent, useRef, useState } from 'react';
import { Flag, Pencil, Plus, Tag, Trash2 } from 'lucide-react';
import { ColorLabel } from './Classification';

interface CatalogItem { id: number; name: string; color: string; weight?: number }
interface Draft { id?: number; name: string; color: string; weight: string }

export default function CatalogSettings({ kind, items, onSave, onDelete }: {
  kind: 'tags' | 'priorities';
  items: CatalogItem[];
  onSave: (name: string, color: string, weight: number, id?: number) => Promise<void>;
  onDelete: (id: number) => Promise<void>;
}) {
  const priority = kind === 'priorities';
  const label = priority ? 'Приоритеты' : 'Теги';
  const nameLabel = priority ? 'Название приоритета' : 'Название тега';
  const Icon = priority ? Flag : Tag;
  const [draft, setDraft] = useState<Draft | null>(null);
  const [busy, setBusy] = useState(false);
  const pending = useRef(false);

  function start(item?: CatalogItem) {
    const color = item?.color ?? '#146557';
    setDraft({ id: item?.id, name: item?.name ?? '', color: /^#[\da-f]{6}$/i.test(color) ? color : '#146557', weight: String(item?.weight ?? 0) });
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!draft?.name.trim() || pending.current) return;
    pending.current = true;
    setBusy(true);
    try {
      await onSave(draft.name.trim(), draft.color, Number(draft.weight), draft.id);
      setDraft(null);
    } catch { /* Сообщение показывает рабочая область. */ }
    finally { pending.current = false; setBusy(false); }
  }

  async function remove(item: CatalogItem) {
    if (pending.current || !window.confirm(`Удалить «${item.name}» и снять со всех задач?`)) return;
    pending.current = true;
    setBusy(true);
    try {
      await onDelete(item.id);
      if (draft?.id === item.id) setDraft(null);
    } catch { /* Сообщение показывает рабочая область. */ }
    finally { pending.current = false; setBusy(false); }
  }

  return (
    <section className="settings-catalog" aria-labelledby={`${kind}-title`}>
      <header className="catalog-heading">
        <Icon />
        <h2 id={`${kind}-title`}>{label}</h2>
        <button type="button" className="control-btn" onClick={() => start()} disabled={busy || Boolean(draft)}><Plus />{priority ? 'Добавить приоритет' : 'Добавить тег'}</button>
      </header>
      {draft && <form className="catalog-form" onSubmit={submit}>
        <label>{nameLabel}<input value={draft.name} required maxLength={255} autoFocus onChange={event => setDraft({ ...draft, name: event.target.value })} /></label>
        <label>Цвет<input type="color" value={draft.color} onChange={event => setDraft({ ...draft, color: event.target.value })} /></label>
        {priority && <label>Вес<input type="number" step={1} required value={draft.weight} onChange={event => setDraft({ ...draft, weight: event.target.value })} /></label>}
        <div className="catalog-form-actions">
          <button type="button" className="control-btn" onClick={() => setDraft(null)} disabled={busy}>Отмена</button>
          <button type="submit" className="primary-btn" disabled={busy}>{draft.id === undefined ? 'Создать' : 'Сохранить'}</button>
        </div>
      </form>}
      {items.length > 0 ? <ul className="catalog-list">
        {items.map(item => <li key={item.id}>
          <ColorLabel {...item} />
          {priority && <small>Вес {item.weight}</small>}
          <div className="catalog-row-actions">
            <button type="button" className="icon-btn" onClick={() => start(item)} disabled={busy || Boolean(draft)}
              aria-label={`Изменить «${item.name}»`}><Pencil /></button>
            <button type="button" className="icon-btn editor-delete" onClick={() => void remove(item)} disabled={busy}
              aria-label={`Удалить «${item.name}»`}><Trash2 /></button>
          </div>
        </li>)}
      </ul> : <p className="catalog-empty">{priority ? 'Приоритетов пока нет' : 'Тегов пока нет'}</p>}
    </section>
  );
}
