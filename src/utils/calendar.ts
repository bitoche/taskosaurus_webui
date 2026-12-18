import { RepeatSeries, Task } from '../types';
import { formatLocalDate } from './taskDate';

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
  const due = task.due_date ?? null;
  return due && !task.is_ghost && task.task_status !== 2 && due < today ? today : due;
}

export function repeatGhosts(series: RepeatSeries[], tasks: Task[], date: string): Task[] {
  const occupied = new Set(tasks.filter(task => task.repeat_series_id && task.repeat_occurrence_date)
    .map(task => `${task.repeat_series_id}:${task.repeat_occurrence_date}`));
  const start = weekStart(date);
  const result: Task[] = [];
  [...series].sort((a, b) => a.series_id.localeCompare(b.series_id)).forEach((item, index) => {
    for (let offset = 0; offset < 7; offset++) {
      const key = stepDate(start, offset);
      if (key < item.anchor_date || item.skipped_dates.includes(key) || occupied.has(`${item.series_id}:${key}`)) continue;
      const day = calendarDate(key);
      const daysSinceAnchor = Math.round((day.getTime() - calendarDate(item.anchor_date).getTime()) / 86_400_000);
      const lastDay = new Date(day.getFullYear(), day.getMonth() + 1, 0).getDate();
      if (item.repeat_interval === 'weekly' && daysSinceAnchor % 7 !== 0) continue;
      if (item.repeat_interval === 'monthly' && day.getDate() !== Math.min(item.anchor_day, lastDay)) continue;
      result.push({ task_id: -(index * 7 + offset + 1), is_ghost: true, repeat_series_id: item.series_id,
        repeat_occurrence_date: key, repeat_interval: item.repeat_interval, title: item.title,
        description: item.description, link_to_taskmanager: item.link_to_taskmanager,
        due_date: key, task_status: 1, task_priority_id: item.task_priority_id });
    }
  });
  return result;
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
