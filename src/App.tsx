import { lazy, Suspense, useCallback, useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { fetchCurrentUser, isSessionExpired } from './api';
import { User } from './types';
import AuthScreen from './components/AuthScreen';
import { applyTheme, monokai, presetThemes, solarizedLight, Theme } from './themes';

const Workspace = lazy(() => import('./Workspace'));

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [checking, setChecking] = useState(true);
  const [connectionError, setConnectionError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [guestTheme, setGuestTheme] = useState(() => {
    try {
      const saved = presetThemes.find(theme => theme.id === localStorage.getItem('guest-theme'));
      if (saved) return saved;
    } catch { /* Хранилище может быть отключено. */ }
    return document.documentElement.classList.contains('dark') ? monokai : solarizedLight;
  });
  const [accountTheme, setAccountTheme] = useState<Theme | null>(null);
  const resetSession = useCallback(() => {
    setUser(null);
    setAccountTheme(null);
  }, []);
  const theme = user && accountTheme ? accountTheme : guestTheme;

  useEffect(() => {
    const controller = new AbortController();
    setChecking(true);
    setConnectionError('');
    fetchCurrentUser(controller.signal)
      .then(result => { if (!controller.signal.aborted) setUser(result); })
      .catch(error => {
        if (!controller.signal.aborted && !isSessionExpired(error)) {
          setConnectionError(error instanceof Error ? error.message : 'Проверка сессии не удалась');
        }
      })
      .finally(() => { if (!controller.signal.aborted) setChecking(false); });
    return () => controller.abort();
  }, [attempt]);

  useEffect(() => applyTheme(theme), [theme]);
  useEffect(() => {
    try {
      localStorage.setItem('guest-theme', guestTheme.id);
      localStorage.setItem('theme', guestTheme.mode);
    } catch { /* Хранилище может быть отключено. */ }
  }, [guestTheme]);

  if (checking) return <div className="app-loading" role="status"><Loader2 className="spin-loader" />Проверяем сессию</div>;
  if (!user) return <AuthScreen onSuccess={setUser} connectionError={connectionError}
    onRetry={() => setAttempt(current => current + 1)} theme={guestTheme} onTheme={setGuestTheme} />;
  return (
    <Suspense fallback={<div className="app-loading" role="status"><Loader2 className="spin-loader" />Открываем календарь</div>}>
      <Workspace key={user.user_id} user={user} onSessionExpired={resetSession} theme={theme} onTheme={setAccountTheme} />
    </Suspense>
  );
}
