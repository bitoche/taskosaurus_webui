import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { Archive, CalendarDays, Database, FileStack, Inbox, List, Loader2, LogOut, Plus, RefreshCw, Settings2, Users, X } from 'lucide-react';
import {
  createPriority, createTag, createTask, deletePriority, deleteTagGlobally,
  deleteTask, duplicateTask, fetchTaskById, isSessionExpired, logoutUser,
  updatePriority, updateTag, updateTask, materializeRepeat, saveTemplate, deleteTemplate,
} from './api';
import { CreateTaskDTO, REPEATS_ENABLED, Task, TaskTag, TaskTemplate, TaskTemplateFields, UpdateTaskDTO, User } from './types';
import { useWorkspaceData } from './useWorkspaceData';
import { useTaskDrag } from './useTaskDrag';
import { useThemePreferences } from './useThemePreferences';
import { Theme } from './themes';
import { ColorChoice, priorityLabel, tagLabel } from './components/Classification';
import { calendarDate, calendarMonth, repeatGhosts, taskDay } from './utils/calendar';
import { formatLocalDate } from './utils/taskDate';
import { MonthNavigator, Planner } from './components/Planner';
import TaskList from './components/TaskList';
import TemplateList from './components/TemplateList';
import SqlQueryModal from './components/SqlQueryModal';
import CatalogSettings from './components/CatalogSettings';
import AdminUsersModal from './components/AdminUsersModal';
import DataBackupModal from './components/DataBackupModal';
import ThemeSettings from './components/ThemeSettings';
import ThemePicker from './components/ThemePicker';
import { PageSize, PageSizeSelect, readPageSize } from './components/ListPagination';

const TaskModal = lazy(() => import('./components/TaskModal'));

type View = 'calendar' | 'tasks' | 'inbox' | 'templates' | 'settings';
const quickFilters = [
  { id: 'all', label: 'Все' },
  { id: 'today', label: 'Сегодня' },
  { id: 'overdue', label: 'Просрочено' },
  { id: 'active', label: 'Открытые' },
  { id: 'done', label: 'Выполненные' },
] as const;
type QuickFilter = typeof quickFilters[number]['id'];

function matchesQuickFilter(task: Task, filter: QuickFilter, today: string) {
  const completed = task.task_status === 2;
  switch (filter) {
    case 'today': return !completed && task.due_date === today;
    case 'overdue': return !completed && !task.is_ghost && Boolean(task.due_date && task.due_date < today);
    case 'active': return !completed;
    case 'done': return completed;
    case 'all': return true;
  }
}

type Notice = { id: number; type: 'error' | 'info' | 'warning'; text: string };
const views = [
  { id: 'calendar', label: 'Календарь', icon: CalendarDays },
  { id: 'tasks', label: 'Все задачи', icon: List },
  { id: 'inbox', label: 'Без срока', icon: Inbox },
  { id: 'templates', label: 'Шаблоны', icon: FileStack },
  { id: 'settings', label: 'Настройки', icon: Settings2 },
] as const;

function urlContext() {
  const params = new URLSearchParams(location.search);
  const date = params.get('date');
  const readId = (name: string) => {
    const id = Number(params.get(name));
    return Number.isSafeInteger(id) && id > 0 ? id : null;
  };
  return {
    view: views.find(item => item.id === params.get('view'))?.id ?? 'calendar',
    date: date && /^\d{4}-\d{2}-\d{2}$/.test(date) && date >= '0001-01-08' && date <= '9999-12-24'
      && !Number.isNaN(calendarDate(date).getTime()) && formatLocalDate(calendarDate(date)) === date ? date : null,
    task: readId('task'),
    tag: readId('tag'),
    priority: readId('priority'),
    search: params.get('q') ?? '',
    quick: quickFilters.find(item => item.id === params.get('filter'))?.id ?? 'all',
  };
}

export default function Workspace({ user, onSessionExpired, theme, onTheme }: {
  user: User;
  onSessionExpired: () => void;
  theme: Theme;
  onTheme: (theme: Theme) => void;
}) {
  const data = useWorkspaceData(onSessionExpired);
  const themes = useThemePreferences(onTheme, onSessionExpired);
  const [initialContext] = useState(urlContext);
  const [today, setToday] = useState(() => formatLocalDate(new Date()));
  const [date, setDate] = useState(initialContext.date ?? today);
  const [view, setView] = useState<View>(initialContext.view);
  const [highlight, setHighlight] = useState<Task | null>(null);
  const [quickFilter, setQuickFilter] = useState<QuickFilter>(initialContext.quick);
  const [filterTag, setFilterTag] = useState<number | null>(initialContext.tag);
  const [filterPriority, setFilterPriority] = useState<number | null>(initialContext.priority);
  const [search, setSearch] = useState(initialContext.search);
  const pageSizeKey = `taskosaurus:page-sizes:${user.user_id}`;
  const [pageSizes, setPageSizes] = useState(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(pageSizeKey) ?? '{}');
      return { tasks: readPageSize(saved?.tasks), inbox: readPageSize(saved?.inbox) };
    } catch { return { tasks: readPageSize(null), inbox: readPageSize(null) }; }
  });
  const [linkedTask, setLinkedTask] = useState(initialContext.task);
  const [tool, setTool] = useState<'sql' | 'backup' | 'users' | null>(null);
  const [editor, setEditor] = useState<{ task?: Task; date?: string; draft?: TaskTemplateFields; templateId?: number; templateMode?: boolean; key: number } | null>(null);
  const [notices, setNotices] = useState<Notice[]>([]);
  const [signingOut, setSigningOut] = useState(false);
  const noticeId = useRef(0);
  const editorKey = useRef(0);
  const drag = useTaskDrag(moveTask);

  useEffect(() => {
    try { localStorage.setItem(pageSizeKey, JSON.stringify(pageSizes)); }
    catch { /* Хранилище может быть отключено. */ }
  }, [pageSizeKey, pageSizes]);

  function setPageSize(list: keyof typeof pageSizes, size: PageSize) {
    setPageSizes(current => ({ ...current, [list]: size }));
  }

  useEffect(() => {
    if (linkedTask === null || data.loading) return;
    const task = data.tasks.find(item => item.task_id === linkedTask);
    if (task) setEditor({ task, key: ++editorKey.current });
    else {
      if (data.loadError) return;
      const notice = { id: noticeId.current++, type: 'error' as const, text: 'Задача по ссылке недоступна' };
      setNotices(items => [...items.slice(-3), notice]);
    }
    setLinkedTask(null);
  }, [linkedTask, data.loading, data.loadError, data.tasks]);

  useEffect(() => {
    const url = new URL(location.href);
    const context = {
      view, date, tag: filterTag, priority: filterPriority,
      filter: quickFilter === 'all' ? null : quickFilter,
      q: search || null,
      task: editor?.task?.task_id ?? linkedTask,
    };
    for (const [name, value] of Object.entries(context)) {
      if (value === null) url.searchParams.delete(name);
      else url.searchParams.set(name, String(value));
    }
    if (url.href !== location.href) history.replaceState(history.state, '', url);
  }, [view, date, filterTag, filterPriority, quickFilter, search, editor, linkedTask]);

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

  const ghosts = useMemo(() => REPEATS_ENABLED && view === 'calendar' ? repeatGhosts(data.series, data.tasks, date) : [],
    [view, data.series, data.tasks, date]);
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
    for (const ghost of ghosts) {
      const series = data.series.find(item => item.series_id === ghost.repeat_series_id);
      if (series) result.set(ghost.task_id, series.tag_ids.flatMap(id => tagsById.get(id) ?? []));
    }
    return result;
  }, [data.tags, data.assignments, data.series, ghosts]);

  const appliedTag = data.tags.some(tag => tag.task_tag_id === filterTag) ? filterTag : null;
  const appliedPriority = data.priorities.some(priority => priority.priority_id === filterPriority) ? filterPriority : null;
  const showQuickFilters = view === 'calendar' || view === 'tasks';
  const appliedQuickFilter = showQuickFilters ? quickFilter : 'all';
  const allCalendarTasks = useMemo(() => [...data.tasks, ...ghosts], [data.tasks, ghosts]);
  const visibleTasks = useMemo(() => allCalendarTasks.filter(task =>
    (appliedTag === null || tagsByTask.get(task.task_id)?.some(tag => tag.task_tag_id === appliedTag))
    && (appliedPriority === null || task.task_priority_id === appliedPriority)
    && matchesQuickFilter(task, appliedQuickFilter, today)
  ), [allCalendarTasks, tagsByTask, appliedTag, appliedPriority, appliedQuickFilter, today]);
  const filterKey = `${appliedTag}:${appliedPriority}:${appliedQuickFilter}`;
  const inboxCount = data.tasks.filter(task => !task.due_date).length;

  function notify(type: Notice['type'], text: string) {
    const notice = { id: noticeId.current++, type, text };
    setNotices(items => [...items.slice(-3), notice]);
  }

  function report(error: unknown, fallback: string) {
    if (!isSessionExpired(error)) notify('error', error instanceof Error ? error.message : fallback);
  }

  function openCreate(due: string, draft?: TaskTemplateFields) {
    setEditor({ date: due, draft, key: ++editorKey.current });
  }

  function openTemplate(template?: TaskTemplate) {
    setEditor({ draft: template, templateId: template?.template_id, templateMode: true, key: ++editorKey.current });
  }

  async function removeTemplate(template: TaskTemplate) {
    if (!window.confirm(`Удалить шаблон «${template.title}»?`)) return;
    try {
      await data.mutate(async () => {
        await deleteTemplate(template.template_id);
        data.setTemplates(items => items.filter(item => item.template_id !== template.template_id));
      });
    } catch (error) { report(error, 'Не удалось удалить шаблон'); }
  }

  async function resolveGhost(task: Task) {
    if (!task.is_ghost) return task;
    const saved = await materializeRepeat(task.repeat_series_id!, task.repeat_occurrence_date!);
    data.upsertTask(saved);
    const series = data.series.find(item => item.series_id === task.repeat_series_id);
    if (series) data.setAssignments(items => [...items.filter(item => item.task_id !== saved.task_id),
      ...series.tag_ids.map(tagId => ({ task_id: saved.task_id, task_tag_id: tagId }))]);
    return saved;
  }

  function openTask(task: Task) {
    if (task.is_ghost) {
      void data.mutate(async () => {
        const saved = await resolveGhost(task);
        setEditor({ task: saved, key: ++editorKey.current });
      }, task.task_id).then(() => data.refresh()).catch(error => report(error, 'Не удалось создать повторение'));
      return;
    }
    setEditor({ task, key: ++editorKey.current });
  }

  async function saveTask(values: CreateTaskDTO, removedTags: number[], again: boolean) {
    if (editor?.templateMode) {
      const templateId = editor.templateId;
      await data.mutate(async () => {
        const saved = await saveTemplate({ title: values.title, description: values.description,
          link_to_taskmanager: values.link_to_taskmanager, task_priority_id: values.task_priority_id,
          tag_ids: values.add_tag_ids ?? [] }, templateId);
        data.setTemplates(items => [...items.filter(item => item.template_id !== saved.template_id), saved]
          .sort((a, b) => a.title.localeCompare(b.title, 'ru')));
        setEditor(null);
      });
      return;
    }
    const task = editor?.task;
    await data.mutate(async () => {
      const saved = task ? await updateTask(task.task_id, {
        ...values,
        task_id: task.task_id,
        title: values.title === task.title.trim() ? undefined : values.title,
        description: values.description === (task.description?.trim() || null) ? undefined : values.description,
        link_to_taskmanager: values.link_to_taskmanager === (task.link_to_taskmanager?.trim() || null) ? undefined : values.link_to_taskmanager,
        due_date: values.due_date === (task.due_date ?? null) ? undefined : values.due_date,
        task_priority_id: values.task_priority_id === (task.task_priority_id ?? null) ? undefined : values.task_priority_id,
        remove_tag_ids: removedTags,
      }) : await createTask(values);
      data.upsertTask(saved);
      const addedTags = values.add_tag_ids ?? [];
      if (addedTags.length || removedTags.length) {
        data.setAssignments(items => [
          ...items.filter(item => item.task_id !== saved.task_id || !removedTags.includes(item.task_tag_id)),
          ...addedTags.filter(tagId => !items.some(item => item.task_id === saved.task_id && item.task_tag_id === tagId))
            .map(tagId => ({ task_id: saved.task_id, task_tag_id: tagId })),
        ]);
      }
      if (again) openCreate(editor?.date ?? '', editor?.draft);
      else setEditor(null);
      if (!task && editor?.draft) notify('info', 'Задача создана из шаблона');
    }, task?.task_id);
    void data.refresh();
  }

  async function patchTask(task: Task, changes: Pick<UpdateTaskDTO, 'due_date' | 'task_status' | 'closed_dttm' | 'is_pinned'>) {
    const id = task.task_id;
    try {
      await data.mutate(async () => {
        const actual = await resolveGhost(task);
        data.upsertTask({ ...actual, ...changes });
        try {
          data.upsertTask(await updateTask(actual.task_id, { task_id: actual.task_id, ...changes }));
        } catch (error) {
          data.upsertTask(actual);
          throw error;
        }
      }, id);
      if (task.is_ghost) void data.refresh();
    } catch (error) {
      report(error, 'Не удалось изменить задачу');
    }
  }

  function moveTask(dragged: Task, due: string) {
    const task = dragged.is_ghost ? dragged : data.tasks.find(item => item.task_id === dragged.task_id);
    if (!task || data.pending.has(task.task_id) || task.task_status === 2 || (task.due_date ?? '') === due) return false;
    if (due === today && task.due_date && task.due_date < today
      && !window.confirm(`Перенести просроченную задачу «${task.title}» на сегодня?`)) return false;
    void patchTask(task, { due_date: due || null });
    return true;
  }

  function showTask(task: Task) {
    const day = taskDay(task, today);
    setQuickFilter('all');
    if (day) setDate(day);
    setView(day ? 'calendar' : 'inbox');
    setHighlight(task);
  }

  function toggleTask(task: Task) {
    const reopen = task.task_status === 2;
    void patchTask(task, { task_status: reopen ? 1 : 2, closed_dttm: reopen ? null : new Date().toISOString() });
  }

  async function moveSelectedTasks(tasks: Task[], due: string) {
    const results = await Promise.allSettled(tasks.map(task => data.mutate(async () => {
      data.upsertTask(await updateTask(task.task_id, { task_id: task.task_id, due_date: due }));
      return task.task_id;
    }, task.task_id)));
    const moved = results.flatMap(result => result.status === 'fulfilled' ? [result.value] : []);
    if (moved.length === tasks.length) notify('info', `Срок изменён у задач: ${moved.length}`);
    else notify('error', `Срок изменён у ${moved.length} из ${tasks.length} задач`);
    return moved;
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
        <button type="button" className="brand" onClick={() => { setView('calendar'); setDate(today); setQuickFilter('all'); }}>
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
              <button type="button" className="primary-btn" disabled={data.loading} onClick={() => view === 'templates' ? openTemplate() : openCreate(view === 'calendar' ? date : '')}>
                <Plus />{view === 'templates' ? 'Новый шаблон' : 'Новая задача'}
              </button>
            </div>}
          </div>
          {view !== 'settings' && view !== 'templates' && <div className="workspace-filter-row">
            <div className="workspace-filters" role="group" aria-label="Фильтры задач">
              {data.tags.length > 0 && <ColorChoice label="Тег" empty="Все теги" items={data.tags.map(tagLabel)}
                value={appliedTag} onChange={setFilterTag} />}
              {data.priorities.length > 0 && <ColorChoice label="Приоритет" empty="Все приоритеты" items={data.priorities.map(priorityLabel)}
                value={appliedPriority} onChange={setFilterPriority} />}
              {(appliedTag !== null || appliedPriority !== null) && <button type="button" className="control-btn" onClick={() => { setFilterTag(null); setFilterPriority(null); }}><X />Сбросить</button>}
            </div>
            {showQuickFilters && <div className="quick-filters" role="group" aria-label="Быстрые фильтры задач">
            {quickFilters.map(({ id, label }) => <button type="button" className="control-btn" key={id}
              aria-pressed={quickFilter === id} onClick={() => {
                setQuickFilter(id);
                if (view === 'calendar' && (id === 'today' || id === 'overdue')) setDate(today);
              }}>{label}</button>)}
            </div>}
          </div>}
          {data.loadError && <div className="workspace-error" role="alert">
            <span>{data.loadError}</span>
            <button type="button" className="control-btn" disabled={data.refreshing} onClick={() => void data.refresh()}>Повторить</button>
          </div>}
          {data.loading ? <div className="inline-loading" role="status"><Loader2 className="spin-loader" />Загружаем задачи</div>
            : view === 'calendar' || view === 'inbox' ? <Planner key={view} date={date} today={today} tasks={visibleTasks}
              allTasks={allCalendarTasks} filterKey={filterKey} inboxPageSize={pageSizes.inbox} onInboxPageSize={size => setPageSize('inbox', size)}
              tags={tagsByTask} priorities={data.priorities} pending={data.pending} inboxOnly={view === 'inbox'}
              onSelect={setDate} onCreate={openCreate} onEdit={openTask} onToggle={toggleTask}
              onPin={task => void patchTask(task, { is_pinned: !task.is_pinned })} drag={drag} highlight={highlight} />
            : view === 'tasks' ? <TaskList tasks={visibleTasks} taskTagsMap={tagsByTask} pending={data.pending} today={today}
              priorities={data.priorities}
              filterKey={filterKey} pageSize={pageSizes.tasks} onPageSize={size => setPageSize('tasks', size)}
              onMoveSelected={moveSelectedTasks}
              search={search} onSearch={setSearch}
              onToggleStatus={id => { const task = data.tasks.find(item => item.task_id === id); if (task) toggleTask(task); }}
              onTaskClick={showTask}
              onEditTask={openTask} onDeleteTask={task => { void removeTask(task).catch(error => report(error, 'Не удалось удалить задачу')); }} />
            : view === 'templates' ? <TemplateList templates={data.templates} tags={data.tags} priorities={data.priorities}
              onUse={template => openCreate(today, template)} onEdit={openTemplate} onDelete={template => void removeTemplate(template)} />
            : <div className="workspace-settings">
              <ThemeSettings active={theme} settings={themes} />
              <section className="settings-tools" aria-labelledby="list-settings-heading">
                <h2 id="list-settings-heading">Задач на странице</h2>
                <PageSizeSelect label="Все задачи" value={pageSizes.tasks} onChange={size => setPageSize('tasks', size)} />
                <PageSizeSelect label="Без срока" value={pageSizes.inbox} onChange={size => setPageSize('inbox', size)} />
              </section>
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
        <TaskModal key={editor.key} task={editor.task} defaultDate={editor.date} draft={editor.draft} templateMode={editor.templateMode}
          onSave={saveTask} onClose={() => setEditor(null)}
          pinned={Boolean(data.tasks.find(item => item.task_id === editor.task?.task_id)?.is_pinned)}
          onPin={() => {
            const task = data.tasks.find(item => item.task_id === editor.task?.task_id);
            if (task) void patchTask(task, { is_pinned: !task.is_pinned });
          }}
          onDuplicate={task => data.mutate(async () => {
            const copy = await duplicateTask(task.task_id);
            data.upsertTask(copy);
            data.setAssignments(items => [...items, ...items.filter(item => item.task_id === task.task_id).map(item => ({ ...item, task_id: copy.task_id }))]);
            openTask(copy);
          }, task.task_id)}
          onDelete={async () => { if (editor.task) await removeTask(editor.task); }}
          allTags={data.tags} taskTags={editor.task ? tagsByTask.get(editor.task.task_id) ?? [] : data.tags.filter(tag => editor.draft?.tag_ids.includes(tag.task_tag_id))}
          tagsBusy={editor.task ? data.pending.has(editor.task.task_id) : false}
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
