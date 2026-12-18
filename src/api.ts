import {
  Task,
  CreateTaskDTO,
  UpdateTaskDTO,
  TaskComment,
  TaskTag,
  TaskTagXTask,
  TaskPriority,
  CreatePriorityDTO,
  UpdatePriorityDTO,
  SqlQueryResult,
  User,
  UserAdmin,
  InviteToken,
  ImportSummary,
  TaskTemplate,
  TaskTemplateFields,
} from './types';
import { ThemePreferences } from './themes';

const API_BASE = '/api';

function normalizeDate(date?: string | null): string | null | undefined {
  if (date === undefined) return undefined;
  if (!date || date.trim() === '') return null;
  const tIndex = date.indexOf('T');
  return tIndex !== -1 ? date.slice(0, tIndex) : date;
}

function normalizeDateTime(dateTime?: string | null): string | null | undefined {
  if (dateTime === undefined) return undefined;
  if (!dateTime || dateTime.trim() === '') return null;
  return dateTime;
}

class ApiError extends Error {
  constructor(public readonly status: number, message: string) {
    super(message);
  }
}

export function isSessionExpired(error: unknown) {
  return error instanceof ApiError && error.status === 401;
}

export function isThemeConflict(error: unknown) {
  return error instanceof ApiError && error.status === 409;
}

export function fetchThemePreferences(signal?: AbortSignal) {
  return request<ThemePreferences>(`${API_BASE}/users/me/themes`, { signal });
}

export function saveThemePreferences(preferences: ThemePreferences, signal?: AbortSignal) {
  return request<ThemePreferences>(`${API_BASE}/users/me/themes`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(preferences),
    signal,
  });
}

async function request<T = void>(path: string, options?: RequestInit): Promise<T> {
  const timeout = AbortSignal.timeout(15_000);
  const external = options?.signal;
  const controller = new AbortController();
  const abort = () => controller.abort();
  if (external?.aborted) abort();
  external?.addEventListener('abort', abort, { once: true });
  timeout.addEventListener('abort', abort, { once: true });
  try {
    const response = await fetch(path, {
      ...options,
      credentials: 'include',
      signal: controller.signal,
    });
    const text = await response.text();
    const json = response.headers.get('content-type')?.includes('json');
    let data;
    if (json && text) {
      try { data = JSON.parse(text); }
      catch {
        if (response.ok) throw new Error('Сервер вернул некорректный JSON');
      }
    }
    if (!response.ok) {
      let message = response.status >= 500 ? 'Сервер пока недоступен' : `Ошибка запроса (${response.status})`;
      if (typeof data?.detail === 'string') message = data.detail;
      else if (Array.isArray(data?.detail)) message = data.detail.map((field: { msg?: string }) => field.msg).filter(Boolean).join(', ') || message;
      else if (typeof data?.message === 'string') message = data.message;
      throw new ApiError(response.status, message);
    }
    if (!text.trim()) return undefined as T;
    if (!json) throw new Error('Сервер вернул ответ в неожиданном формате');
    return data as T;
  } catch (error) {
    if (timeout.aborted) throw new Error('Сервер не ответил вовремя. Повторите попытку');
    if (error instanceof TypeError && !controller.signal.aborted) {
      throw new Error('Не удалось подключиться к серверу');
    }
    throw error;
  } finally {
    external?.removeEventListener('abort', abort);
    timeout.removeEventListener('abort', abort);
  }
}

function normalizeTask(task: Task): Task {
  return {
    ...task,
    due_date: normalizeDate(task.due_date) ?? null,
    description: task.description ?? null,
    link_to_taskmanager: task.link_to_taskmanager ?? null,
  };
}

export async function fetchRepeatSeries(signal?: AbortSignal): Promise<import('./types').RepeatSeries[]> {
  return request(`${API_BASE}/tasks/repeat-series`, { signal });
}

export async function fetchTemplates(signal?: AbortSignal): Promise<TaskTemplate[]> {
  return request(`${API_BASE}/tasks/templates`, { signal });
}

export async function saveTemplate(values: TaskTemplateFields, id?: number): Promise<TaskTemplate> {
  return request(`${API_BASE}/tasks/templates${id === undefined ? '' : `/${id}`}`, {
    method: id === undefined ? 'POST' : 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(values),
  });
}

export async function deleteTemplate(id: number): Promise<void> {
  return request(`${API_BASE}/tasks/templates/${id}`, { method: 'DELETE' });
}

export async function materializeRepeat(seriesId: string, date: string): Promise<Task> {
  return request(`${API_BASE}/tasks/repeat-series/${encodeURIComponent(seriesId)}/occurrences`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ date }),
  });
}

export async function fetchAllTasks(signal?: AbortSignal): Promise<Task[]> {
  const tasks = await request<Task[]>(`${API_BASE}/tasks`, { signal });
  return tasks.map(normalizeTask);
}

export async function createTask(task: CreateTaskDTO): Promise<Task> {
  const path = `${API_BASE}/tasks`;
  const payload = {
    ...task,
    description: task.description?.trim() || null,
    link_to_taskmanager: task.link_to_taskmanager?.trim() || null,
    due_date: normalizeDate(task.due_date) ?? null,
    closed_dttm: normalizeDateTime(task.closed_dttm),
  };
  return request<Task>(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
}

export async function updateTask(taskId: number, task: UpdateTaskDTO): Promise<Task> {
  const path = `${API_BASE}/tasks/${taskId}`;
  const { task_id, ...body } = task;
  const payload: Record<string, any> = { ...body };
  if (body.due_date !== undefined) {
    payload.due_date = normalizeDate(body.due_date);
  }
  if (body.closed_dttm !== undefined) {
    payload.closed_dttm = normalizeDateTime(body.closed_dttm);
  }
  if (body.description !== undefined) {
    payload.description = body.description?.trim() || null;
  }
  if (body.link_to_taskmanager !== undefined) {
    payload.link_to_taskmanager = body.link_to_taskmanager?.trim() || null;
  }
  return request<Task>(path, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
}

export async function deleteTask(taskId: number): Promise<void> {
  await request<void>(`${API_BASE}/tasks/${taskId}`, { method: 'DELETE' });
}

export async function duplicateTask(taskId: number): Promise<Task> {
  return request<Task>(`${API_BASE}/tasks/${taskId}/duplicate`, { method: 'POST' });
}

export async function fetchTaskComments(taskId: number, signal?: AbortSignal): Promise<TaskComment[]> {
  const path = `${API_BASE}/tasks/${taskId}/comments`;
  return request<TaskComment[]>(path, { signal });
}

export async function addTaskComment(taskId: number, text: string): Promise<TaskComment> {
  const path = `${API_BASE}/tasks/comment`;
  return request<TaskComment>(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ task_id: taskId, text }),
  });
}

export async function deleteTaskComment(commentId: number): Promise<void> {
  await request<void>(`${API_BASE}/tasks/comment/delete/${commentId}`, { method: 'DELETE' });
}

export async function fetchAllTags(signal?: AbortSignal): Promise<TaskTag[]> {
  return request<TaskTag[]>(API_BASE + "/task_tags", { signal });
}

export async function fetchTaskTagsXTask(signal?: AbortSignal): Promise<TaskTagXTask[]> {
  return request<TaskTagXTask[]>(API_BASE + "/task_tags/tasks", { signal });
}

export async function createTag(tagText: string, tagColor: string): Promise<TaskTag> {
  const path = `${API_BASE}/task_tags`;
  return request<TaskTag>(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ tag_text: tagText, tag_color: tagColor }),
  });
}

export async function assignTagToTask(taskTagId: number, taskId: number): Promise<TaskTagXTask> {
  const path = `${API_BASE}/task_tags/assign`;
  return request<TaskTagXTask>(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ task_tag_id: taskTagId, task_id: taskId }),
  });
}

export async function unassignTagFromTask(taskTagId: number, taskId: number): Promise<void> {
  await request<void>(`${API_BASE}/task_tags/unassign/${taskTagId}/task/${taskId}`, { method: 'DELETE' });
}

export async function deleteTagGlobally(taskTagId: number): Promise<void> {
  await request<void>(`${API_BASE}/task_tags/${taskTagId}`, { method: 'DELETE' });
}

export async function updateTag(tagId: number, tagText: string, tagColor: string): Promise<TaskTag> {
  const path = `${API_BASE}/task_tags/${tagId}`;
  return request<TaskTag>(path, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ tag_text: tagText, tag_color: tagColor }),
  });
}

export async function fetchAllPriorities(signal?: AbortSignal): Promise<TaskPriority[]> {
  return request<TaskPriority[]>(API_BASE + "/priority", { signal });
}

export async function createPriority(dto: CreatePriorityDTO): Promise<TaskPriority> {
  const path = `${API_BASE}/priority`;
  return request<TaskPriority>(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(dto),
  });
}

export async function updatePriority(dto: UpdatePriorityDTO): Promise<TaskPriority> {
  const path = `${API_BASE}/priority/${dto.priority_id}`;
  return request<TaskPriority>(path, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(dto),
  });
}

export async function deletePriority(priorityId: number): Promise<void> {
  await request<void>(`${API_BASE}/priority/${priorityId}`, { method: 'DELETE' });
}

export async function fetchTaskById(taskId: number): Promise<Task> {
  const path = `${API_BASE}/tasks/${taskId}`;
  return normalizeTask(await request<Task>(path));
}

export async function executeTaskQuery(sql: string, signal?: AbortSignal): Promise<SqlQueryResult> {
  const path = `${API_BASE}/tasks/query`;
  return request<SqlQueryResult>(path, {
    method: 'POST',
    signal,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ query: sql }),
  });
}

// ── Аутентификация и инвайты ─────────────────────────────────────────────────

export async function loginUser(username: string, password: string): Promise<User> {
  return request<User>(`${API_BASE}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password }),
  });
}

export async function logoutUser(): Promise<void> {
  await request<void>(`${API_BASE}/auth/logout`, {
    method: 'POST',
  });
}

export async function fetchCurrentUser(signal?: AbortSignal): Promise<User> {
  return request<User>(`${API_BASE}/auth/me`, { signal });
}

export async function createInviteToken(expiresHours?: number): Promise<InviteToken> {
  return request<InviteToken>(`${API_BASE}/auth/invites`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ expires_hours: expiresHours }),
  });
}

export async function fetchActiveInvites(): Promise<InviteToken[]> {
  return request<InviteToken[]>(`${API_BASE}/auth/invites`);
}

export async function deleteInviteToken(token: string): Promise<void> {
  await request<void>(`${API_BASE}/auth/invites/${encodeURIComponent(token)}`, {
    method: 'DELETE',
  });
}

export async function registerWithInvite(token: string, username: string, password: string): Promise<User> {
  return request<User>(`${API_BASE}/auth/register-with-invite`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ token, username, password }),
  });
}

// ── Управление пользователями (только для админа) ────────────────────────────

export async function fetchUsersList(): Promise<UserAdmin[]> {
  return request<UserAdmin[]>(`${API_BASE}/users`);
}

export async function deleteUser(userId: number): Promise<void> {
  await request<void>(`${API_BASE}/users/${userId}`, {
    method: 'DELETE',
  });
}

export async function revokeUserSessions(userId: number): Promise<{ message: string; token_version: number }> {
  return request<{ message: string; token_version: number }>(`${API_BASE}/users/${userId}/revoke-sessions`, {
    method: 'POST',
  });
}

// ── Экспорт и Импорт данных ──────────────────────────────────────────────────

export async function exportMyData(): Promise<any> {
  return request<any>(`${API_BASE}/users/me/export`);
}

export async function importMyData(data: any): Promise<ImportSummary> {
  return request<ImportSummary>(`${API_BASE}/users/me/import`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  });
}

export async function exportUserDataByAdmin(userId: number): Promise<any> {
  return request<any>(`${API_BASE}/users/${userId}/export`);
}

export async function importUserDataByAdmin(userId: number, data: any): Promise<ImportSummary> {
  return request<ImportSummary>(`${API_BASE}/users/${userId}/import`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  });
}
