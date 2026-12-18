import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { CalendarDays, Check, ChevronDown, ChevronLeft, ChevronRight, Circle, Inbox, Pin, Plus } from 'lucide-react';
import { Task, TaskPriority, TaskTag } from '../types';
import { calendarDate, calendarMonth, fullDay, shortDay, stepDate, taskDay, weekLabel, weekStart } from '../utils/calendar';
import { formatLocalDate, getCompletionDiff } from '../utils/taskDate';
import { getDaysInfo, getLocalWeekends } from '../holidays';
import type { useTaskDrag } from '../useTaskDrag';
import { useCalendarSpotlight } from '../useCalendarSpotlight';
import { ColorLabel, priorityLabel, tagLabel } from './Classification';
import RedmineLink from './RedmineLink';
import { ListPager, PageSize, PageSizeSelect, useListPage } from './ListPagination';

const weekdays = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'];

type TaskDrag = ReturnType<typeof useTaskDrag>;

export function MonthNavigator({ selected, today, onSelect, drag }: {
  selected: string;
  today: string;
  onSelect: (date: string) => void;
  drag: TaskDrag;
}) {
  const [month, setMonth] = useState(selected.slice(0, 7));
  useEffect(() => setMonth(selected.slice(0, 7)), [selected]);
  const first = `${month}-01`;
  const start = weekStart(first);
  const shift = (delta: number) => {
    const date = calendarDate(first);
    date.setMonth(date.getMonth() + delta);
    setMonth(formatLocalDate(date).slice(0, 7));
  };
  return (
    <div className="month-navigator">
      <div className="month-heading">
        <h2>{calendarMonth.format(calendarDate(first)).replace(/\s*г\.$/, '')}</h2>
        <div className="month-arrows">
          <button type="button" className="icon-btn" onClick={() => shift(-1)} aria-label="Предыдущий месяц"><ChevronLeft /></button>
          <button type="button" className="icon-btn" onClick={() => shift(1)} aria-label="Следующий месяц"><ChevronRight /></button>
        </div>
      </div>
      <div className="mini-calendar">
        {weekdays.map(day => <span className="mini-weekday" key={day}>{day}</span>)}
        {Array.from({ length: 42 }, (_, index) => {
          const date = stepDate(start, index);
          const drop = drag.target(date, 'month', () => onSelect(date < today ? today : date));
          return (
            <button type="button" key={date} aria-label={fullDay.format(calendarDate(date))}
              aria-current={date === today ? 'date' : undefined} aria-pressed={date === selected}
              className={`${date.startsWith(month) ? '' : 'outside-month'} ${drop.active ? 'can-drop' : ''} ${drop.hovered ? 'is-drop-target' : ''}`}
              {...drop.handlers}
              onClick={() => onSelect(date)}>{Number(date.slice(-2))}</button>
          );
        })}
      </div>
    </div>
  );
}

interface PlannerProps {
  date: string;
  today: string;
  tasks: Task[];
  allTasks: Task[];
  inboxPageSize: PageSize;
  onInboxPageSize: (size: PageSize) => void;
  filterKey: string;
  tags: Map<number, TaskTag[]>;
  priorities: TaskPriority[];
  pending: ReadonlySet<number>;
  onSelect: (date: string) => void;
  onCreate: (date: string) => void;
  onEdit: (task: Task) => void;
  onToggle: (task: Task) => void;
  onPin: (task: Task) => void;
  drag: TaskDrag;
  highlight: Task | null;
  inboxOnly?: boolean;
}

export function Planner({
  date, today, tasks, allTasks, inboxPageSize, onInboxPageSize, filterKey,
  tags, priorities, pending, onSelect, onCreate, onEdit, onToggle, onPin, drag, highlight, inboxOnly,
}: PlannerProps) {
  const start = weekStart(date);
  const weekFrame = useCalendarSpotlight(start, !inboxOnly);
  const end = stepDate(start, 6);
  const days = useMemo(() => Array.from({ length: 7 }, (_, index) => stepDate(start, index)), [start]);
  const [dayOff, setDayOff] = useState(new Map<string, boolean>());
  const [inboxOpen, setInboxOpen] = useState(false);
  const inboxContent = useId();
  const highlightedCard = useRef<HTMLLIElement>(null);
  const priorityMap = useMemo(() => new Map(priorities.map(priority => [priority.priority_id, priority])), [priorities]);

  useEffect(() => {
    if (inboxOnly) return;
    let active = true;
    setDayOff(getLocalWeekends(calendarDate(start), calendarDate(end)));
    void getDaysInfo(calendarDate(start), calendarDate(end)).then(result => {
      if (active) setDayOff(result);
    });
    return () => { active = false; };
  }, [start, end, inboxOnly]);

  const groups = useMemo(() => {
    const sorted = [...tasks].sort((a, b) => {
      const byStatus = Number(a.task_status === 2) - Number(b.task_status === 2);
      const aWeight = priorityMap.get(a.task_priority_id ?? 0)?.priority_sorting_weight ?? Number.MAX_SAFE_INTEGER;
      const bWeight = priorityMap.get(b.task_priority_id ?? 0)?.priority_sorting_weight ?? Number.MAX_SAFE_INTEGER;
      return byStatus || aWeight - bWeight || a.task_id - b.task_id;
    });
    const byDay = new Map<string, Task[]>();
    for (const task of sorted) {
      const day = taskDay(task, today) ?? '';
      const group = byDay.get(day);
      if (group) group.push(task);
      else byDay.set(day, [task]);
    }
    return byDay;
  }, [tasks, today, priorityMap]);

  const weekTasks = allTasks.filter(task => task.due_date && task.due_date >= start && task.due_date <= end);
  const done = weekTasks.filter(task => task.task_status === 2).length;
  const inbox = groups.get('') ?? [];
  const openTasks = inbox.filter(task => task.task_status !== 2);
  const closedTasks = inbox.filter(task => task.task_status === 2);
  const highlightedOpen = openTasks.findIndex(task => task.task_id === highlight?.task_id);
  const highlightedClosed = closedTasks.findIndex(task => task.task_id === highlight?.task_id);
  const openPage = useListPage(openTasks.length, inboxPageSize, filterKey, highlightedOpen);
  const closedPage = useListPage(closedTasks.length, inboxPageSize, filterKey, highlightedClosed);
  const [closedOpen, setClosedOpen] = useState(false);
  const pinned = allTasks.filter(task => task.is_pinned);

  useEffect(() => {
    if (highlightedClosed >= 0) setClosedOpen(true);
  }, [highlightedClosed]);

  useEffect(() => {
    if (!highlight) return;
    const card = highlightedCard.current;
    card?.querySelector<HTMLButtonElement>('.planner-task-title')?.focus({ preventScroll: true });
    card?.scrollIntoView({
      block: 'nearest',
      behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
    });
  }, [highlight, openPage.index, closedPage.index, closedOpen]);

  function renderTask(task: Task, inPinnedPanel = false) {
    const completed = task.task_status === 2;
    const overdue = !completed && !task.is_ghost && task.due_date && task.due_date < today;
    const diff = completed ? getCompletionDiff(task.due_date, task.closed_dttm) : null;
    const priority = priorityMap.get(task.task_priority_id ?? 0);
    const taskTags = tags.get(task.task_id) ?? [];
    const busy = pending.has(task.task_id);
    const meta = overdue ? `Срок · ${shortDay.format(calendarDate(task.due_date!))}`
      : diff?.overdueClosed ? `Просрочка · ${diff.overdueClosed} дн.`
      : diff?.earlyClosed ? `Досрочно · ${diff.earlyClosed} дн.` : null;
    const isHighlighted = !inPinnedPanel && highlight?.task_id === task.task_id;

    return (
      <li ref={isHighlighted ? highlightedCard : undefined}
        className={`planner-task${completed ? ' is-done' : ''}${task.is_ghost ? ' is-ghost' : ''}${drag.task?.task_id === task.task_id ? ' is-dragging' : ''}${isHighlighted ? ' is-highlighted' : ''}`}
        key={task.task_id} draggable={!busy && !completed}
        onDragStart={event => { if (!busy && !completed) drag.start(event, task); }}
        onDragEnd={drag.end}>
        <button type="button" className="task-check" disabled={busy} aria-pressed={completed}
          aria-label={`${completed ? 'Вернуть в работу' : 'Выполнить'}: ${task.title}`}
          onClick={() => onToggle(task)}>
          <span>{completed ? <Check /> : null}</span>
        </button>
        <div className="planner-task-body">
          <button type="button" className="planner-task-title" disabled={busy} onClick={() => onEdit(task)}>
            <span>{task.title}</span>
            {task.is_ghost && <small>Повторение</small>}
            {meta && <small className={overdue || diff?.overdueClosed ? 'task-overdue' : undefined}>{meta}</small>}
          </button>
          <div className="planner-labels">
            {priority && <ColorLabel {...priorityLabel(priority)} />}
            {taskTags.map(tag => <ColorLabel key={tag.task_tag_id} {...tagLabel(tag)} />)}
          </div>
          {!task.is_ghost && <RedmineLink value={task.link_to_taskmanager} />}
        </div>
        <button type="button" className="icon-btn planner-pin" disabled={busy}
          aria-label={`${task.is_pinned ? 'Открепить' : 'Закрепить'}: ${task.title}`}
          aria-pressed={Boolean(task.is_pinned)} onClick={() => onPin(task)}><Pin /></button>
      </li>
    );
  }

  const inboxDrop = drag.target('', 'inbox', () => setInboxOpen(true));
  const inboxPanel = (
    <section className={`inbox-panel ${inboxDrop.active ? 'can-drop' : ''} ${inboxDrop.hovered ? 'is-drop-target' : ''}`}
      aria-labelledby="inbox-title" {...inboxDrop.handlers}>
      <div className="inbox-heading">
        <Inbox aria-hidden="true" />
        <h2 id="inbox-title">Без срока</h2>
        <span className="plain-count">{inbox.length}</span>
        {!inboxOnly && <button type="button" className="icon-btn inbox-toggle" aria-label="Задачи без срока"
          aria-expanded={inboxOpen} aria-controls={inboxContent} onClick={() => setInboxOpen(open => !open)}><ChevronDown /></button>}
        <button type="button" className="icon-btn" onClick={() => onCreate('')} aria-label="Добавить задачу без срока"><Plus /></button>
      </div>
      <div id={inboxContent} hidden={!inboxOnly && !inboxOpen}>
        {inboxOnly && <div className="inbox-page-size"><PageSizeSelect label="Задач на странице" value={inboxPageSize} onChange={onInboxPageSize} /></div>}
        {openTasks.length > 0
          ? <ul className="planner-task-list inbox-task-list">{openTasks.slice(openPage.start, openPage.end).map(task => renderTask(task))}</ul>
          : <p className="inbox-empty">Открытых задач без срока нет</p>}
        <ListPager label="Страницы открытых задач без срока" page={openPage} />
        {closedTasks.length > 0 && <details className="inbox-closed" open={closedOpen} onToggle={event => setClosedOpen(event.currentTarget.open)}>
          <summary>Закрытые задачи ({closedTasks.length})</summary>
          {closedOpen && <>
            <ul className="planner-task-list inbox-task-list">{closedTasks.slice(closedPage.start, closedPage.end).map(task => renderTask(task))}</ul>
            <ListPager label="Страницы закрытых задач без срока" page={closedPage} />
          </>}
        </details>}
      </div>
    </section>
  );

  if (inboxOnly) return inboxPanel;

  return (
    <>
      <section className="week-panel" aria-labelledby="week-title">
        <div className="week-toolbar">
          <div className="week-heading">
            <CalendarDays aria-hidden="true" />
            <h2 id="week-title">{weekLabel(start)}</h2>
          </div>
          <div className="week-controls">
            <button type="button" className="control-btn today-control" onClick={() => onSelect(today)}>Сегодня</button>
            <div className="period-arrows">
              <button type="button" className="icon-btn" aria-label="Предыдущая неделя" onClick={() => onSelect(stepDate(date, -7))}><ChevronLeft /></button>
              <button type="button" className="icon-btn" aria-label="Следующая неделя" onClick={() => onSelect(stepDate(date, 7))}><ChevronRight /></button>
            </div>
            <label className="jump-date">
              <span className="sr-only">Перейти к дате</span>
              <input type="date" min="0001-01-08" max="9999-12-24" value={date}
                onChange={event => { if (event.target.value && event.target.validity.valid) onSelect(event.target.value); }} />
            </label>
          </div>
        </div>
        <div className="week-calendar" key={start} ref={weekFrame}>
          <div className="calendar-shadow" aria-hidden="true" />
          <div className="calendar-reveal" aria-hidden="true" />
          <div className="week-dates" aria-label="Дни недели">
            {days.map((day, index) => (
              <button type="button" key={day} className={`week-date${dayOff.get(day) ? ' day-off' : ''}`}
                aria-pressed={day === date} aria-current={day === today ? 'date' : undefined}
                aria-label={fullDay.format(calendarDate(day))} onClick={() => onSelect(day)}>
                <span>{weekdays[index]}</span>
                <time dateTime={day}>{Number(day.slice(-2))}</time>
                <i className={groups.has(day) ? 'has-tasks' : ''} />
              </button>
            ))}
          </div>
          <div className="week-columns">
            {days.map(day => {
              const items = groups.get(day) ?? [];
              const drop = drag.target(day, 'week');
              return (
                <section key={day} aria-label={fullDay.format(calendarDate(day))}
                  className={`day-column ${day === date ? 'selected-day' : ''} ${dayOff.get(day) ? 'day-off' : ''} ${drop.active ? 'can-drop' : ''} ${drop.hovered ? 'is-drop-target' : ''}`}
                  {...drop.handlers}>
                  <div className="day-agenda-heading">{fullDay.format(calendarDate(day))}</div>
                  {items.length > 0 && <ul className="planner-task-list">{items.map(task => renderTask(task))}</ul>}
                  {!items.length && day === date && <p className="empty-day"><Circle aria-hidden="true" />Задач на день нет</p>}
                  <button type="button" className="add-day-task" onClick={() => onCreate(day)}
                    aria-label={`Добавить задачу: ${fullDay.format(calendarDate(day))}`}><Plus /><span>Добавить</span></button>
                </section>
              );
            })}
          </div>
        </div>
      </section>
      <div className="planner-lower">
        <div className="planner-side">
          <section className="week-summary" aria-labelledby="summary-title">
            <div className="summary-copy">
              <h2 id="summary-title">Итог недели</h2>
              <p>По срокам недели выполнено <strong>{done} из {weekTasks.length}</strong></p>
            </div>
            <div className="week-progress" aria-hidden="true">
              {days.map((day, index) => {
                const items = weekTasks.filter(task => task.due_date === day);
                const closed = items.filter(task => task.task_status === 2).length;
                return <div key={day} className="progress-cell"><div><i style={{ transform: `scaleX(${items.length ? closed / items.length : 0})` }} /></div><span>{weekdays[index]}</span></div>;
              })}
            </div>
          </section>
          <section className="pinned-panel" aria-labelledby="pinned-title">
            <h2 id="pinned-title">Закреплённые</h2>
            {pinned.length ? <ul className="planner-task-list">{pinned.map(task => renderTask(task, true))}</ul>
              : <p className="inbox-empty">Закрепите задачу кнопкой с булавкой</p>}
          </section>
        </div>
        {inboxPanel}
      </div>
    </>
  );
}
