import { useEffect, useRef, useState } from 'react';
import { fetchThemePreferences, isSessionExpired, isThemeConflict, saveThemePreferences } from './api';
import { presetThemes, Theme, ThemePreferences } from './themes';

export function useThemePreferences(onTheme: (theme: Theme) => void, onSessionExpired: () => void) {
  const [preferences, setPreferences] = useState<ThemePreferences | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const lifetime = useRef<AbortController>();
  const writing = useRef(false);

  useEffect(() => {
    const controller = new AbortController();
    lifetime.current = controller;
    setLoading(true);
    setError('');
    void fetchThemePreferences(controller.signal).then(result => {
      if (!controller.signal.aborted) setPreferences(result);
    }).catch(reason => {
      if (controller.signal.aborted) return;
      if (isSessionExpired(reason)) onSessionExpired();
      else setError('Не удалось загрузить личные темы');
    }).finally(() => {
      if (!controller.signal.aborted) setLoading(false);
    });
    return () => controller.abort();
  }, [attempt, onSessionExpired]);

  useEffect(() => {
    if (!preferences?.active_theme) return;
    const theme = [...presetThemes, ...preferences.custom_themes].find(item => item.id === preferences.active_theme);
    if (theme) onTheme(theme);
  }, [onTheme, preferences]);

  async function save(changes: Pick<ThemePreferences, 'active_theme' | 'custom_themes'>) {
    const signal = lifetime.current?.signal;
    if (!signal || signal.aborted || !preferences || writing.current) return false;
    writing.current = true;
    setSaving(true);
    setError('');
    try {
      const saved = await saveThemePreferences({ ...changes, revision: preferences.revision }, signal);
      if (signal.aborted) return false;
      setPreferences(saved);
      return true;
    } catch (reason) {
      if (signal.aborted) return false;
      if (isSessionExpired(reason)) onSessionExpired();
      else if (isThemeConflict(reason)) {
        try {
          setPreferences(await fetchThemePreferences(signal));
          if (!signal.aborted) setError('Темы изменились на другом устройстве. Список обновлён, проверьте изменения и сохраните снова.');
        } catch {
          if (!signal.aborted) {
            setPreferences(null);
            setError('Не удалось загрузить изменения с сервера');
          }
        }
      } else setError(reason instanceof Error ? reason.message : 'Не удалось сохранить тему');
      return false;
    } finally {
      writing.current = false;
      if (!signal.aborted) setSaving(false);
    }
  }

  const options = preferences ? [...presetThemes, ...preferences.custom_themes] : [];
  const select = (id: string) => preferences && options.some(theme => theme.id === id)
    ? save({ active_theme: id, custom_themes: preferences.custom_themes })
    : Promise.resolve(false);

  return { preferences, options, loading, saving, error, save, select, reload: () => setAttempt(value => value + 1) };
}
