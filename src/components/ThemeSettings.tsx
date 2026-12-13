import { FormEvent, useState } from 'react';
import { Check, Palette, Pencil, Plus, Trash2 } from 'lucide-react';
import { accentText, contrast, monokai, presetThemes, solarizedLight, Theme, ThemeColors } from '../themes';
import type { useThemePreferences } from '../useThemePreferences';

const colors: { key: keyof ThemeColors; label: string }[] = [
  { key: 'background', label: 'Фон' },
  { key: 'surface', label: 'Карточки' },
  { key: 'text', label: 'Текст' },
  { key: 'accent', label: 'Акцент' },
  { key: 'spotlight', label: 'Подсветка' },
];

export default function ThemeSettings({ active, settings }: {
  active: Theme;
  settings: ReturnType<typeof useThemePreferences>;
}) {
  const { preferences, saving, loading, error, save, reload } = settings;
  const [draft, setDraft] = useState<Theme | null>(null);
  const custom = preferences?.custom_themes ?? [];
  const textContrast = draft ? Math.min(
    contrast(draft.colors.text, draft.colors.background),
    contrast(draft.colors.text, draft.colors.surface),
  ) : 0;

  function createDraft() {
    setDraft({ ...active, id: crypto.randomUUID(), name: '', colors: { ...active.colors } });
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!draft?.name.trim() || textContrast < 4.5) return;
    const theme = { ...draft, name: draft.name.trim() };
    const updated = custom.some(item => item.id === theme.id)
      ? custom.map(item => item.id === theme.id ? theme : item)
      : [...custom, theme];
    if (await save({ active_theme: theme.id, custom_themes: updated })) setDraft(null);
  }

  async function remove(theme: Theme) {
    if (!window.confirm(`Удалить тему «${theme.name}»?`)) return;
    const fallback = theme.mode === 'dark' ? monokai : solarizedLight;
    await save({
      active_theme: active.id === theme.id ? fallback.id : active.id,
      custom_themes: custom.filter(item => item.id !== theme.id),
    });
  }

  return (
    <section className="settings-catalog theme-settings" aria-labelledby="themes-title">
      <header className="catalog-heading">
        <Palette aria-hidden="true" />
        <h2 id="themes-title">Темы оформления</h2>
        <button type="button" className="control-btn" disabled={!preferences || saving || !!draft || custom.length >= 20}
          onClick={createDraft}><Plus />Создать тему</button>
      </header>
      {loading && <p className="catalog-empty" role="status">Загружаем темы</p>}
      {error && <div className="theme-error" role="alert">
        <span>{error}</span>
        {!preferences && !loading && <button type="button" className="control-btn" onClick={reload}>Повторить</button>}
      </div>}
      {preferences && <>
        <ul className="theme-list" aria-label="Доступные темы">
          {[...presetThemes, ...custom].map(theme => {
            const selected = theme.id === active.id;
            const editable = !presetThemes.includes(theme);
            return <li key={theme.id} className="theme-tile">
              <button type="button" className="theme-choice" aria-pressed={selected} disabled={saving}
                onClick={() => { if (!selected) void save({ active_theme: theme.id, custom_themes: custom }); }}>
                <span className="theme-sample" aria-hidden="true" style={{
                  background: theme.colors.background, color: theme.colors.text,
                }}>
                  <span style={{ background: theme.colors.surface }}>Аа</span>
                  <i style={{ background: theme.colors.accent }} />
                </span>
                <span>{theme.name}</span>
                {selected && <Check aria-hidden="true" />}
              </button>
              {editable && <div className="theme-actions">
                <button type="button" className="icon-btn" disabled={saving || !!draft} aria-label={`Изменить тему «${theme.name}»`}
                  onClick={() => setDraft(theme)}><Pencil /></button>
                <button type="button" className="icon-btn editor-delete" disabled={saving || !!draft} aria-label={`Удалить тему «${theme.name}»`}
                  onClick={() => void remove(theme)}><Trash2 /></button>
              </div>}
            </li>;
          })}
        </ul>
        {draft && <form className="theme-editor" onSubmit={submit}>
          <div className="theme-fields">
            <label>Название темы
              <input autoFocus required maxLength={48} value={draft.name} onChange={event => setDraft({ ...draft, name: event.target.value })} />
            </label>
            <label>Режим
              <select value={draft.mode} onChange={event => setDraft({ ...draft, mode: event.target.value === 'dark' ? 'dark' : 'light' })}>
                <option value="light">Светлый</option>
                <option value="dark">Тёмный</option>
              </select>
            </label>
          </div>
          <div className="theme-colors">
            {colors.map(({ key, label }) => <label key={key}>{label}
              <input type="color" value={draft.colors[key]} onChange={event => setDraft({
                ...draft, colors: { ...draft.colors, [key]: event.target.value },
              })} />
            </label>)}
          </div>
          <div className="theme-preview" role="img" aria-label="Предпросмотр темы"
            style={{
              background: `radial-gradient(circle at 75% 55%, ${draft.colors.spotlight}55, transparent 70%), ${draft.colors.background}`,
              color: draft.colors.text,
            }}>
            <div style={{ background: draft.colors.surface }}>
              <span>Календарь</span><span style={{ background: draft.colors.accent, color: accentText(draft.colors.accent) }}>Сегодня</span>
            </div>
          </div>
          {textContrast < 4.5 && <p className="theme-error" role="alert">Усильте контраст текста с фоном и карточками</p>}
          <div className="theme-editor-actions">
            <button type="button" className="control-btn" disabled={saving} onClick={() => setDraft(null)}>Отмена</button>
            <button type="submit" className="primary-btn" disabled={saving || textContrast < 4.5}>Сохранить тему</button>
          </div>
        </form>}
      </>}
    </section>
  );
}
