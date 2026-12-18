import { useCallback, useEffect, useRef, useState } from 'react';
import { fetchAllPriorities, fetchAllTags, fetchAllTasks, fetchRepeatSeries, fetchTaskTagsXTask, fetchTemplates, isSessionExpired } from './api';
import { REPEATS_ENABLED, RepeatSeries, Task, TaskPriority, TaskTag, TaskTagXTask, TaskTemplate } from './types';

export function useWorkspaceData(onSessionExpired: () => void) {
  const [tasks, setTasks] = useState<Task[]>([]);
  const [series, setSeries] = useState<RepeatSeries[]>([]);
  const [templates, setTemplates] = useState<TaskTemplate[]>([]);
  const [tags, setTags] = useState<TaskTag[]>([]);
  const [assignments, setAssignments] = useState<TaskTagXTask[]>([]);
  const [priorities, setPriorities] = useState<TaskPriority[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [pending, setPending] = useState<ReadonlySet<number>>(new Set());
  const active = useRef(false);
  const mutations = useRef(new Set<number | symbol>());
  const revision = useRef(0);
  const request = useRef<AbortController>();
  const refreshQueued = useRef(false);

  const refresh = useCallback(async () => {
    if (mutations.current.size > 0) {
      refreshQueued.current = true;
      return;
    }
    refreshQueued.current = false;
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    const { signal } = controller;
    const startedAt = revision.current;
    setRefreshing(true);
    try {
      const [nextTasks, nextTags, nextAssignments, nextPriorities, nextSeries, nextTemplates] = await Promise.allSettled([
        fetchAllTasks(signal), fetchAllTags(signal), fetchTaskTagsXTask(signal), fetchAllPriorities(signal),
        REPEATS_ENABLED ? fetchRepeatSeries(signal) : Promise.resolve([]), fetchTemplates(signal),
      ]);
      if (signal.aborted || startedAt !== revision.current) return;
      const failed = [nextTasks, nextTags, nextAssignments, nextPriorities, nextSeries, nextTemplates].find(result => result.status === 'rejected' && isSessionExpired(result.reason));
      if (failed) { onSessionExpired(); return; }
      if (nextTasks.status === 'fulfilled') setTasks(nextTasks.value);
      if (nextSeries.status === 'fulfilled') setSeries(nextSeries.value);
      if (nextTemplates.status === 'fulfilled') setTemplates(nextTemplates.value);
      if (nextTags.status === 'fulfilled' && nextAssignments.status === 'fulfilled') {
        setTags(nextTags.value);
        setAssignments(nextAssignments.value);
      }
      if (nextPriorities.status === 'fulfilled') setPriorities(nextPriorities.value);
      const problems = [
        nextTasks.status === 'rejected' ? 'задачи' : '',
        nextTags.status === 'rejected' || nextAssignments.status === 'rejected' ? 'теги' : '',
        nextPriorities.status === 'rejected' ? 'приоритеты' : '',
        nextSeries.status === 'rejected' ? 'повторения' : '',
        nextTemplates.status === 'rejected' ? 'шаблоны' : '',
      ].filter(Boolean);
      setLoadError(problems.length ? `Не удалось обновить ${problems.join(', ')}` : '');
    } finally {
      if (request.current === controller && !signal.aborted) {
        setRefreshing(false);
        setLoading(false);
      }
    }
  }, [onSessionExpired]);

  useEffect(() => {
    active.current = true;
    void refresh();
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') void refresh();
    }, 30_000);
    return () => {
      active.current = false;
      request.current?.abort();
      window.clearInterval(timer);
    };
  }, [refresh]);

  async function mutate<T>(action: () => Promise<T>, taskId?: number): Promise<T> {
    const key = taskId ?? Symbol();
    if (mutations.current.has(key)) throw new Error('Изменения ещё сохраняются');
    mutations.current.add(key);
    revision.current++;
    if (taskId !== undefined) setPending(prev => new Set(prev).add(taskId));
    try {
      return await action();
    } catch (error) {
      if (active.current && isSessionExpired(error)) onSessionExpired();
      throw error;
    } finally {
      mutations.current.delete(key);
      if (active.current && taskId !== undefined) {
        setPending(prev => {
          const next = new Set(prev);
          next.delete(taskId);
          return next;
        });
      }
      if (active.current && refreshQueued.current && mutations.current.size === 0) void refresh();
    }
  }

  function upsertTask(task: Task) {
    setTasks(prev => prev.some(item => item.task_id === task.task_id)
      ? prev.map(item => item.task_id === task.task_id ? task : item)
      : [...prev, task]);
  }

  return {
    tasks, series, templates, setTemplates, tags, assignments, priorities, loading, refreshing, loadError, pending,
    setTasks, setTags, setAssignments, setPriorities, upsertTask, refresh, mutate,
  };
}
