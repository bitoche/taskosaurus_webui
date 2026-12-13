import { FormEvent, useRef, useState } from 'react';
import { ArrowRight, CalendarDays, Check, Eye, EyeOff, Loader2, Plus } from 'lucide-react';
import { loginUser, registerWithInvite } from '../api';
import { User } from '../types';
import { calendarDate, stepDate, weekLabel, weekStart } from '../utils/calendar';
import { formatLocalDate } from '../utils/taskDate';
import { useSpotlight } from '../useSpotlight';
import { presetThemes, Theme } from '../themes';
import ThemePicker from './ThemePicker';
import './AuthScreen.css';

const previewDays = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'];
const previewTasks: Record<number, { title: string; done?: boolean }[]> = {
  0: [{ title: 'План недели', done: true }],
  1: [{ title: 'Разобрать заметки', done: true }],
  2: [{ title: 'Обсудить макет' }, { title: 'Обновить список' }],
  4: [{ title: 'Подвести итоги' }],
};

function CalendarPreview() {
  const start = weekStart(formatLocalDate(new Date()));
  const frame = useSpotlight();
  return (
    <div ref={frame} className="calendar-preview app-frame" data-visual data-ui="calendar"
      data-moment="cursor-spotlight" data-moment-opts='{"radius":200,"grid":false}'
      role="img" aria-label={`Неделя в календаре задач, ${weekLabel(start)}`}>
      <div className="preview-toolbar"><CalendarDays /><strong>{weekLabel(start)}</strong><span>Неделя</span></div>
      <div className="preview-week">
        {previewDays.map((day, index) => (
          <div className={index === 2 ? 'preview-day preview-day-selected' : 'preview-day'} key={day}>
            <div className="preview-date"><span>{day}</span><b>{calendarDate(stepDate(start, index)).getDate()}</b></div>
            <ul>{previewTasks[index]?.map(task => <li key={task.title} className={task.done ? 'preview-done' : undefined}>
              <span>{task.done && <Check />}</span>{task.title}
            </li>)}</ul>
            <Plus className="preview-add" />
          </div>
        ))}
      </div>
    </div>
  );
}

export default function AuthScreen({ onSuccess, connectionError, onRetry, theme, onTheme }: {
  onSuccess: (user: User) => void;
  connectionError: string;
  onRetry: () => void;
  theme: Theme;
  onTheme: (theme: Theme) => void;
}) {
  const [invite, setInvite] = useState(() => new URLSearchParams(location.search).get('invite'));
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const submitting = useRef(false);

  function clearInvite() {
    const url = new URL(location.href);
    url.searchParams.delete('invite');
    history.replaceState(history.state, '', url);
    setInvite(null);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting.current) return;
    setError('');
    const name = username.trim();
    if (!name) { setError('Введите имя пользователя'); return; }
    if (invite && password !== confirmation) { setError('Пароли не совпадают'); return; }
    submitting.current = true;
    setBusy(true);
    try {
      const user = invite ? await registerWithInvite(invite, name, password) : await loginUser(name, password);
      if (invite) clearInvite();
      onSuccess(user);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Не удалось войти');
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  }

  return (
    <>
      <a className="skip-link" href="#auth-username">К форме входа</a>
      <main className="auth-page">
        <section className="auth-shell hero" data-enter aria-labelledby="auth-product">
          <div className="auth-wrap wrap">
            <div className="auth-layout hero-text">
              <div className="auth-hero">
                <div className="brand auth-brand"><img src="/branding/taskosaurus.png" width="36" height="36" alt="" /><span>Task-o-Saurus</span></div>
                <div className="auth-intro">
                  <h1 id="auth-product">Календарь <br />задач</h1>
                  <p className="hero__lead">Планируйте задачи на 7 дней, переносите сроки и отмечайте выполненное</p>
                </div>
                <CalendarPreview />
              </div>
              <div className="auth-access">
                <ThemePicker className="auth-theme" active={theme} options={presetThemes} onSelect={id => {
                  const selected = presetThemes.find(item => item.id === id);
                  if (!selected) return false;
                  onTheme(selected);
                  return true;
                }} />
                <div className="auth-form-wrap">
                  <p className="auth-form-title" id="auth-title">{invite ? 'Создать аккаунт' : 'Вход в календарь'}</p>
                  {invite && <p className="auth-description">Регистрация по приглашению</p>}
                  {connectionError && <div className="auth-error" role="alert">
                    <span>{connectionError}</span><button type="button" onClick={onRetry}>Повторить</button>
                  </div>}
                  <form className="auth-form" aria-labelledby="auth-title" onSubmit={submit} aria-busy={busy}>
                    <label htmlFor="auth-username">Имя пользователя</label>
                    <input id="auth-username" type="text" autoComplete="username" required value={username}
                      onChange={event => setUsername(event.target.value)} />
                    <label htmlFor="auth-password">Пароль</label>
                    <div className="password-field">
                      <input id="auth-password" type={showPassword ? 'text' : 'password'}
                        autoComplete={invite ? 'new-password' : 'current-password'} required minLength={invite ? 8 : undefined}
                        value={password} onChange={event => setPassword(event.target.value)} />
                      <button type="button" className="icon-btn" onClick={() => setShowPassword(value => !value)}
                        aria-label={showPassword ? 'Скрыть пароль' : 'Показать пароль'}>{showPassword ? <EyeOff /> : <Eye />}</button>
                    </div>
                    {invite && <>
                      <label htmlFor="auth-confirmation">Повторите пароль</label>
                      <input id="auth-confirmation" type={showPassword ? 'text' : 'password'} autoComplete="new-password"
                        required value={confirmation} onChange={event => setConfirmation(event.target.value)} />
                    </>}
                    {error && <p className="auth-error" role="alert">{error}</p>}
                    <button type="submit" className="btn btn--primary primary-btn auth-submit-btn" disabled={busy}>
                      {busy ? 'Подождите' : invite ? 'Создать аккаунт' : 'Войти'}
                      {busy ? <Loader2 className="spin-loader" /> : <ArrowRight />}
                    </button>
                    {invite && <button type="button" className="auth-link-btn" disabled={busy} onClick={() => { clearInvite(); setError(''); }}>
                      Войти в существующий аккаунт
                    </button>}
                  </form>
                </div>
              </div>
            </div>
          </div>
        </section>
      </main>
    </>
  );
}
