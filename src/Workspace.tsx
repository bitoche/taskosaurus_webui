import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { Archive, CalendarDays, Database, Inbox, List, Loader2, LogOut, Plus, RefreshCw, Settings2, Users, X } from 'lucide-react';
import {
  assignTagToTask, createPriority, createTag, createTask, deletePriority, deleteTagGlobally,
  deleteTask, duplicateTask, fetchTaskById, isSessionExpired, logoutUser,
  unassignTagFromTask, updatePriority, updateTag, updateTask,
} from './api';
import { CreateTaskDTO, Task, TaskTag, UpdateTaskDTO, User } from './types';
import { useWorkspaceData } from './useWorkspaceData';
import { useTaskDrag } from './useTaskDrag';
import { useThemePreferences } from './useThemePreferences';
import { Theme } from './themes';
import { ColorChoice, priorityLabel, tagLabel } from './components/Classification';
import { calendarDate, calendarMonth, taskDay } from './utils/calendar';
import { formatLocalDate } from './utils/taskDate';
import { MonthNavigator, Planner } from './components/Planner';
import TaskList from './components/TaskList';
import SqlQueryModal from './components/SqlQueryModal';
import CatalogSettings from './components/CatalogSettings';
import AdminUsersModal from './components/AdminUsersModal';
import DataBackupModal from './components/DataBackupModal';
import ThemeSettings from './components/ThemeSettings';
import ThemePicker from './components/ThemePicker';

const TaskModal = lazy(() => import('./components/TaskModal'));

type View = 'calendar' | 'tasks' | 'inbox' | 'settings';
type Notice = { id: number; type: 'error' | 'info' | 'warning'; text: string };
const views = [
  { id: 'calendar', label: 'Календарь', icon: CalendarDays },
  { id: 'tasks', label: 'Все задачи', icon: List },
  { id: 'inbox', label: 'Без срока', icon: Inbox },
  { id: 'settings', label: 'Настройки', icon: Settings2 },
] as const;

export default function Workspace({ user, onSessionExpired, theme, onTheme }: {
  user: User;
  onSessionExpired: () => void;
  theme: Theme;
  onTheme: (theme: Theme) => void;
}) {
  const data = useWorkspaceData(onSessionExpired);
  const themes = useThemePreferences(onTheme, onSessionExpired);
  const [today, setToday] = useState(() => formatLocalDate(new Date()));
  const [date, setDate] = useState(today);
  const [view, setView] = useState<View>('calendar');
  const [highlight, setHighlight] = useState<Task | null>(null);
  const [filterTag, setFilterTag] = useState<number | null>(null);
  const [filterPriority, setFilterPriority] = useState<number | null>(null);
  const [tool, setTool] = useState<'sql' | 'backup' | 'users' | null>(null);
  const [editor, setEditor] = useState<{ task?: Task; date?: string; key: number } | null>(null);
  const [notices, setNotices] = useState<Notice[]>([]);
  const [signingOut, setSigningOut] = useState(false);
  const noticeId = useRef(0);
  const editorKey = useRef(0);
  const drag = useTaskDrag(moveTask);

  useEffect(() => {
    if (!highlight) return;
    const timer = window.setTimeout(() => setHighlight(null), 3000);
    return () => window.clearTimeout(timer);
  }, [highlight]);

  useEffect(() => {
    const updateToday = () => {
      const current = formatLocalDate(new Date());
      setToday(current);
      setDate(selected => selected === today ? current : selected);
    };
    const timer = window.setInterval(updateToday, 30_000);
    document.addEventListener('visibilitychange', updateToday);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', updateToday);
    };
  }, [today]);

  useEffect(() => {
    const head = notices[0];
    if (!head) return;
    const timer = window.setTimeout(() => setNotices(items => items.filter(item => item.id !== head.id)), 7000);
    return () => window.clearTimeout(timer);
  }, [notices[0]]);

  const tagsByTask = useMemo(() => {
    const result = new Map<number, TaskTag[]>();
    const tagsById = new Map(data.tags.map(tag => [tag.task_tag_id, tag]));
    for (const assignment of data.assignments) {
      const tag = tagsById.get(assignment.task_tag_id);
      if (!tag) continue;
      const tags = result.get(assignment.task_id);
      if (tags) tags.push(tag);
      else result.set(assignment.task_id, [tag]);
    }
    return result;
  }, [data.tags, data.assignments]);

  const appliedTag = data.tags.some(tag => tag.task_tag_id === filterTag) ? filterTag : null;
  const appliedPriority = data.priorities.some(priority => priority.priority_id === filterPriority) ? filterPriority : null;
  const visibleTasks = useMemo(() => data.tasks.filter(task =>
    (appliedTag === null || tagsByTask.get(task.task_id)?.some(tag => tag.task_tag_id === appliedTag))
    && (appliedPriority === null || task.task_priority_id === appliedPriority)
  ), [data.tasks, tagsByTask, appliedTag, appliedPriority]);
  const inboxCount = data.tasks.filter(task => taskDay(task, today) === null).length;

  function notify(type: Notice['type'], text: string) {
    const notice = { id: noticeId.current++, type, text };
    setNotices(items => [...items.slice(-3), notice]);
  }

  function report(error: unknown, fallback: string) {
    if (!isSessionExpired(error)) notify('error', error instanceof Error ? error.message : fallback);
  }

  function openCreate(due: string) {
    setEditor({ date: due, key: ++editorKey.current });
  }

  function openTask(task: Task) {
    setEditor({ task, key: ++editorKey.current });
  }

  async function saveTask(values: CreateTaskDTO, tagIds: number[], again: boolean) {
    const task = editor?.task;
    await data.mutate(async () => {
      const saved = task ? await updateTask(task.task_id, { task_id: task.task_id, ...values }) : await createTask(values);
      data.upsertTask(saved);
      if (!task && tagIds.length) {
        const results = await Promise.allSettled(tagIds.map(id => assignTagToTask(id, saved.task_id)));
        data.setAssignments(items => [...items, ...results.flatMap(result => result.status === 'fulfilled' ? [result.value] : [])]);
        if (results.some(result => result.status === 'rejected')) notify('error', 'Задача создана. Часть тегов не добавилась');
      }
      if (again) openCreate(editor?.date ?? '');
      else setEditor(null);
    }, task?.task_id);
  }

  async function patchTask(task: Task, changes: Pick<UpdateTaskDTO, 'due_date' | 'task_status' | 'closed_dttm'>) {
    const id = task.task_id;
    try {
      await data.mutate(async () => {
        data.upsertTask({ ...task, ...changes });
        try {
          data.upsertTask(await updateTask(id, { task_id: id, ...changes }));
        } catch (error) {
          data.upsertTask(task);
          throw error;
        }
      }, id);
    } catch (error) {
      report(error, 'Не удалось изменить задачу');
    }
  }

  function moveTask(id: number, due: string) {
    const task = data.tasks.find(item => item.task_id === id);
    if (!task || data.pending.has(id) || task.task_status === 2 || (task.due_date ?? '') === due) return false;
    if (due === today && task.due_date && task.due_date < today
      && !window.confirm(`Перенести просроченную задачу «${task.title}» на сегодня?`)) return false;
    void patchTask(task, { due_date: due || null });
    return true;
  }

  function showTask(task: Task) {
    const day = taskDay(task, today);
    if (day) setDate(day);
    setView(day ? 'calendar' : 'inbox');
    setHighlight(task);
  }

  function toggleTask(task: Task) {
    const reopen = task.task_status === 2;
    void patchTask(task, { task_status: reopen ? 1 : 2, closed_dttm: reopen ? null : new Date().toISOString() });
  }

  async function removeTask(task: Task) {
    if (!window.confirm(`Удалить задачу «${task.title}»?`)) return;
    await data.mutate(async () => {
      await deleteTask(task.task_id);
      data.setTasks(items => items.filter(item => item.task_id !== task.task_id));
      data.setAssignments(items => items.filter(item => item.task_id !== task.task_id));
      setEditor(current => current?.task?.task_id === task.task_id ? null : current);
    }, task.task_id);
  }

  async function changeTag(taskId: number, tagId: number, assign: boolean) {
    await data.mutate(async () => {
      if (assign) {
        const item = await assignTagToTask(tagId, taskId);
        data.setAssignments(items => items.some(entry => entry.task_id === taskId && entry.task_tag_id === tagId) ? items : [...items, item]);
      } else {
        await unassignTagFromTask(tagId, taskId);
        data.setAssignments(items => items.filter(item => item.task_id !== taskId || item.task_tag_id !== tagId));
      }
    }, taskId);
  }

  async function updateCatalog<T>(action: () => Promise<T>) {
    try {
      return await data.mutate(action);
    } catch (error) {
      report(error, 'Не удалось сохранить изменения');
      throw error;
    }
  }

  function addTag(text: string, color: string) {
    return updateCatalog(async () => {
      const tag = await createTag(text, color);
      data.setTags(items => [...items, tag]);
      return tag;
    });
  }

  async function signOut() {
    setSigningOut(true);
    try {
      await logoutUser();
      onSessionExpired();
    } catch (error) {
      if (isSessionExpired(error)) onSessionExpired();
      else report(error, 'Не удалось выйти из аккаунта');
    } finally {
      setSigningOut(false);
    }
  }

  const notifications = <div className="toast-container" aria-live="polite">
    {notices.map(notice => <div key={notice.id} className={`toast toast-${notice.type}`}>
      <span>{notice.text}</span>
      <button type="button" className="icon-btn" aria-label="Закрыть уведомление" onClick={() => setNotices(items => items.filter(item => item.id !== notice.id))}><X /></button>
    </div>)}
  </div>;
  return (
    <div className="workspace">
      <a className="skip-link" href="#workspace-main">К задачам</a>
      <header className="workspace-bar">
        <button type="button" className="brand" onClick={() => { setView('calendar'); setDate(today); }}>
          <img src="/branding/taskosaurus.png" width="32" height="32" alt="" /><span>Task-o-Saurus</span>
        </button>
        <div className="bar-actions">
          <button type="button" className="icon-btn sync-control" onClick={() => void data.refresh()}
            aria-label="Обновить данные" title="Обновить данные" disabled={data.refreshing}>
            <RefreshCw className={data.refreshing ? 'spin-icon' : undefined} />
          </button>
          <ThemePicker active={theme} options={themes.options} onSelect={themes.select}
            busy={themes.loading || themes.saving} error={themes.error}
            onRetry={!themes.preferences && !themes.loading ? themes.reload : undefined} />
          <button type="button" className="account-control" onClick={() => setTool('backup')} aria-label={`Данные аккаунта: ${user.username}`}>
            <span className="account-avatar" aria-hidden="true">{Array.from(user.username)[0]?.toLocaleUpperCase()}</span>
            <span className="account-name">{user.username}</span>
          </button>
        </div>
      </header>
      <div className="workspace-layout">
        <aside className="workspace-sidebar">
          <nav className="workspace-nav" aria-label="Рабочее пространство">
            {views.map(({ id, label, icon: Icon }) => (
              <button type="button" key={id} onClick={() => setView(id)} aria-current={view === id ? 'page' : undefined}>
                <Icon /><span>{label}</span>{id === 'inbox' && inboxCount > 0 && <small>{inboxCount}</small>}
              </button>
            ))}
          </nav>
          <MonthNavigator selected={date} today={today} drag={drag} onSelect={next => { setDate(next); setView('calendar'); }} />
        </aside>
        <main className="workspace-main" id="workspace-main" tabIndex={-1} data-enter>
          <div className="page-heading">
            <div>
              <h1>{views.find(item => item.id === view)?.label}</h1>
              {view === 'calendar' && <p>{calendarMonth.format(calendarDate(date)).replace(/\s*г\.$/, '')}</p>}
            </div>
            {view !== 'settings' && <div className="page-actions">
              {(view === 'calendar' || view === 'tasks') && <button type="button" className="control-btn sql-tool-button"
                aria-label="SQL-запросы" title="SQL-запросы" onClick={() => setTool('sql')}><Database /><span>SQL</span></button>}
              <button type="button" className="primary-btn" disabled={data.loading} onClick={() => openCreate(view === 'calendar' ? date : '')}>
                <Plus />Новая задача
              </button>
            </div>}
          </div>
          {view !== 'settings' && (data.tags.length > 0 || data.priorities.length > 0) && (
            <div className="workspace-filters" aria-label="Фильтры задач">
              {data.tags.length > 0 && <ColorChoice label="Тег" empty="Все теги" items={data.tags.map(tagLabel)}
                value={appliedTag} onChange={setFilterTag} />}
              {data.priorities.length > 0 && <ColorChoice label="Приоритет" empty="Все приоритеты" items={data.priorities.map(priorityLabel)}
                value={appliedPriority} onChange={setFilterPriority} />}
              {(appliedTag !== null || appliedPriority !== null) && <button type="button" className="control-btn" onClick={() => { setFilterTag(null); setFilterPriority(null); }}><X />Сбросить</button>}
            </div>
          )}
          {data.loadError && <div className="workspace-error" role="alert">
            <span>{data.loadError}</span>
            <button type="button" className="control-btn" disabled={data.refreshing} onClick={() => void data.refresh()}>Повторить</button>
          </div>}
          {data.loading ? <div className="inline-loading" role="status"><Loader2 className="spin-loader" />Загружаем задачи</div>
            : view === 'calendar' || view === 'inbox' ? <Planner date={date} today={today} tasks={visibleTasks}
              tags={tagsByTask} priorities={data.priorities} pending={data.pending} inboxOnly={view === 'inbox'}
              onSelect={setDate} onCreate={openCreate} onEdit={openTask} onToggle={toggleTask} drag={drag} highlight={highlight} />
            : view === 'tasks' ? <TaskList tasks={visibleTasks} taskTagsMap={tagsByTask} pending={data.pending} today={today}
              priorities={data.priorities}
              onToggleStatus={id => { const task = data.tasks.find(item => item.task_id === id); if (task) toggleTask(task); }}
              onTaskClick={showTask}
              onEditTask={openTask} onDeleteTask={task => { void removeTask(task).catch(error => report(error, 'Не удалось удалить задачу')); }} />
            : <div className="workspace-settings">
              <ThemeSettings active={theme} settings={themes} />
              <CatalogSettings kind="tags" items={data.tags.map(tagLabel)}
                onSave={async (text, color, _weight, id) => {
                  if (id === undefined) { await addTag(text, color); return; }
                  await updateCatalog(async () => {
                    const tag = await updateTag(id, text, color);
                    data.setTags(items => items.map(item => item.task_tag_id === id ? tag : item));
                  });
                }}
                onDelete={id => updateCatalog(async () => {
                  await deleteTagGlobally(id);
                  data.setTags(items => items.filter(item => item.task_tag_id !== id));
                  data.setAssignments(items => items.filter(item => item.task_tag_id !== id));
                  setFilterTag(current => current === id ? null : current);
                })} />
              <CatalogSettings kind="priorities" items={data.priorities.map(priority => ({
                ...priorityLabel(priority), weight: priority.priority_sorting_weight,
              }))}
                onSave={(name, color, weight, id) => updateCatalog(async () => {
                  const fields = { priority_name: name, priority_color: color, priority_sorting_weight: weight };
                  const priority = id === undefined ? await createPriority(fields) : await updatePriority({ ...fields, priority_id: id });
                  data.setPriorities(items => id === undefined ? [...items, priority] : items.map(item => item.priority_id === id ? priority : item));
                })}
                onDelete={id => updateCatalog(async () => {
                  await deletePriority(id);
                  data.setPriorities(items => items.filter(item => item.priority_id !== id));
                  data.setTasks(items => items.map(item => item.task_priority_id === id ? { ...item, task_priority_id: null } : item));
                  setFilterPriority(current => current === id ? null : current);
                })} />
              <section className="settings-tools">
                <h2>Данные и аккаунт</h2>
                <button type="button" className="control-btn" onClick={() => setTool('backup')}><Archive />Импорт и экспорт</button>
                {user.role === 'admin' && <button type="button" className="control-btn" onClick={() => setTool('users')}><Users />Пользователи</button>}
                <button type="button" className="control-btn" disabled={signingOut} onClick={() => void signOut()}><LogOut />Выйти</button>
              </section>
            </div>}
        </main>
      </div>
      <footer className="workspace-footer">
        <a href="https://github.com/bitoche/taskosaurus_webui/issues" target="_blank" rel="noopener noreferrer">
          Сообщить об ошибке интерфейса
        </a>
      </footer>
      {editor && <Suspense fallback={<div className="toast-container" role="status"><div className="toast">Открываем задачу…</div></div>}>
        <TaskModal key={editor.key} task={editor.task} defaultDate={editor.date}
          onSave={saveTask} onClose={() => setEditor(null)}
          onDuplicate={task => data.mutate(async () => {
            const copy = await duplicateTask(task.task_id);
            data.upsertTask(copy);
            data.setAssignments(items => [...items, ...items.filter(item => item.task_id === task.task_id).map(item => ({ ...item, task_id: copy.task_id }))]);
            openTask(copy);
          }, task.task_id)}
          onDelete={async () => { if (editor.task) await removeTask(editor.task); }}
          allTags={data.tags} taskTags={editor.task ? tagsByTask.get(editor.task.task_id) ?? [] : []}
          tagsBusy={editor.task ? data.pending.has(editor.task.task_id) : false}
          onAssignTag={async tagId => { if (editor.task) await changeTag(editor.task.task_id, tagId, true); }}
          onRemoveTag={async tagId => { if (editor.task) await changeTag(editor.task.task_id, tagId, false); }}
          onCreateTag={addTag} allPriorities={data.priorities} />
      </Suspense>}
      {tool === 'sql' && <SqlQueryModal isOpen onClose={() => setTool(null)} user={user}
        onSelectTask={async id => {
          try {
            const task = data.tasks.find(item => item.task_id === id) ?? await fetchTaskById(id);
            setTool(null);
            openTask(task);
          } catch (error) { report(error, 'Не удалось открыть задачу'); }
        }} notifications={notifications} />}
      {tool === 'users' && user.role === 'admin' && <AdminUsersModal isOpen onClose={() => setTool(null)}
        currentAdminId={user.user_id} onNotify={notify} onRefreshData={data.refresh} notifications={notifications} />}
      {tool === 'backup' && <DataBackupModal isOpen onClose={() => setTool(null)}
        username={user.username} role={user.role} onNotify={notify} onRefreshData={data.refresh} notifications={notifications} />}
      {!tool && notifications}
    </div>
  );
}
