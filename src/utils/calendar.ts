import { Task } from '../types';
import { formatLocalDate, getTaskClosedDateKey } from './taskDate';

export function calendarDate(key: string) {
  return new Date(`${key}T12:00:00`);
}

export function stepDate(key: string, days: number) {
  const date = calendarDate(key);
  date.setDate(date.getDate() + days);
  return formatLocalDate(date);
}

export function weekStart(key: string) {
  return stepDate(key, -((calendarDate(key).getDay() + 6) % 7));
}

export function taskDay(task: Task, today: string): string | null {
  if (task.task_status === 2) {
    return getTaskClosedDateKey(task.closed_dttm) ?? task.due_date ?? null;
  }
  const due = task.due_date;
  return due && due < today ? today : due ?? null;
}

export const fullDay = new Intl.DateTimeFormat('ru', { day: 'numeric', month: 'long', weekday: 'long' });
export const shortDay = new Intl.DateTimeFormat('ru', { day: 'numeric', month: 'short' });
export const calendarMonth = new Intl.DateTimeFormat('ru', { month: 'long', year: 'numeric' });

export function weekLabel(start: string) {
  const end = stepDate(start, 6);
  const first = calendarDate(start);
  const last = calendarDate(end);
  const left = start.slice(0, 7) === end.slice(0, 7) ? first.getDate() : shortDay.format(first);
  return `${left}–${shortDay.format(last)}`;
}
