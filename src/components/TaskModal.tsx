import { FormEvent, useEffect, useRef, useState } from 'react';
import { Check, ChevronDown, Copy, Link2, Pin, Plus, Send, Trash2, X } from 'lucide-react';
import { addTaskComment, deleteTaskComment, fetchTaskComments } from '../api';
import { CreateTaskDTO, REPEATS_ENABLED, RepeatInterval, Task, TaskComment, TaskPriority, TaskTag, TaskTemplateFields } from '../types';
import { formatLocalDateTimeInput, parseAsLocalDate } from '../utils/taskDate';
import { MarkdownEditor, RenderedMarkdown } from './MarkdownEditor';
import ModalFrame from './ModalFrame';
import { ColorChoice, ColorLabel, priorityLabel, tagLabel } from './Classification';
import './TaskModal.css';

interface Props {
  task?: Task;
  defaultDate?: string;
  draft?: TaskTemplateFields;
  templateMode?: boolean;
  onSave: (task: CreateTaskDTO, removedTags: number[], again: boolean) => Promise<void>;
  onDuplicate: (task: Task) => Promise<void>;
  onDelete: () => Promise<void>;
  onClose: () => void;
  pinned: boolean;
  onPin: () => void;
  allTags: TaskTag[];
  taskTags: TaskTag[];
  tagsBusy: boolean;
  onCreateTag: (text: string, color: string) => Promise<TaskTag>;
  allPriorities: TaskPriority[];
}

export default function TaskModal({
  task, defaultDate, draft, templateMode, onSave, onDuplicate, onDelete, onClose, pinned, onPin, allTags, taskTags,
  tagsBusy, onCreateTag, allPriorities,
}: Props) {
  const taskId = task?.task_id;
  const initial = task ?? draft;
  const initialDue = task?.due_date ?? defaultDate ?? '';
  const initialClosed = formatLocalDateTimeInput(task?.closed_dttm);
  const [title, setTitle] = useState(initial?.title ?? '');
  const [description, setDescription] = useState(initial?.description ?? '');
  const [due, setDue] = useState(initialDue);
  const [link, setLink] = useState(initial?.link_to_taskmanager ?? '');
  const [closed, setClosed] = useState(initialClosed);
  const [priority, setPriority] = useState(initial?.task_priority_id ?? null);
  const [more, setMore] = useState(Boolean(initialClosed || initial?.link_to_taskmanager));
  const [initialTags] = useState(taskTags);
  const [localTags, setLocalTags] = useState(taskTags);
  const [repeat, setRepeat] = useState<RepeatInterval | ''>(task?.repeat_interval ?? '');
  const [linkCopied, setLinkCopied] = useState(false);
  const [tagsOpen, setTagsOpen] = useState(false);
  const [tagName, setTagName] = useState('');
  const [tagColor, setTagColor] = useState('#146557');
  const [creatingTag, setCreatingTag] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [comments, setComments] = useState<TaskComment[]>([]);
  const [comment, setComment] = useState('');
  const [commentsLoading, setCommentsLoading] = useState(Boolean(taskId));
  const [commentBusy, setCommentBusy] = useState(false);
  const [commentError, setCommentError] = useState('');
  const formBusy = useRef(false);
  const commentSending = useRef(false);
  const tagSending = useRef(false);
  const titleRef = useRef<HTMLInputElement>(null);
  const tagNameRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (taskId === undefined) return;
    const controller = new AbortController();
    void fetchTaskComments(taskId, controller.signal).then(result => {
      if (!controller.signal.aborted) setComments(result);
    }).catch(reason => {
      if (!controller.signal.aborted) setCommentError(reason instanceof Error ? reason.message : 'Не удалось загрузить комментарии');
    }).finally(() => {
      if (!controller.signal.aborted) setCommentsLoading(false);
    });
    return () => controller.abort();
  }, [taskId]);

  const addedTags = localTags.filter(tag => !initialTags.some(item => item.task_tag_id === tag.task_tag_id));
  const removedTags = initialTags.filter(tag => !localTags.some(item => item.task_tag_id === tag.task_tag_id));
  const changed = title !== (initial?.title ?? '') || description !== (initial?.description ?? '')
    || due !== initialDue || closed !== initialClosed || link !== (initial?.link_to_taskmanager ?? '')
    || priority !== (initial?.task_priority_id ?? null) || addedTags.length > 0 || removedTags.length > 0
    || (REPEATS_ENABLED && repeat !== (task?.repeat_interval ?? '')) || Boolean(comment.trim());
  const selectedTags = localTags;
  const availableTags = allTags.filter(tag => !selectedTags.some(item => item.task_tag_id === tag.task_tag_id));

  function close() {
    if (busy || commentBusy || tagsBusy || creatingTag) return;
    if (!changed || window.confirm('Закрыть редактор и сбросить несохранённые изменения?')) onClose();
  }

  async function runAction(action: () => Promise<void>) {
    if (formBusy.current || tagsBusy || creatingTag) return;
    formBusy.current = true;
    setBusy(true);
    setError('');
    try { await action(); }
    catch (reason) { setError(reason instanceof Error ? reason.message : 'Не удалось сохранить задачу'); }
    finally { formBusy.current = false; setBusy(false); }
  }

  function save(again = false, complete = false) {
    if (!title.trim()) { setError('Введите название задачи'); titleRef.current?.focus(); return; }
    if (titleRef.current?.form?.reportValidity() === false) return;
    if (REPEATS_ENABLED && repeat && !due && repeat !== task?.repeat_interval) { setError('Укажите срок для повторяющейся задачи'); return; }
    if (comment.trim() && !window.confirm('Сохранить задачу без отправки черновика комментария?')) return;
    void runAction(async () => {
      const values: CreateTaskDTO = {
        title: title.trim(), description: description.trim() || null, due_date: due || null,
        link_to_taskmanager: link.trim() || null, task_priority_id: priority,
        add_tag_ids: (task ? addedTags : selectedTags).map(tag => tag.task_tag_id),
      };
      if (REPEATS_ENABLED && !templateMode && repeat !== (task?.repeat_interval ?? '')) values.repeat_interval = repeat || null;
      if (complete) {
        values.task_status = 2;
        values.closed_dttm = new Date().toISOString();
      } else if (closed !== initialClosed) {
        values.task_status = closed ? 2 : 1;
        values.closed_dttm = closed ? new Date(closed).toISOString() : null;
      }
      await onSave(values, removedTags.map(tag => tag.task_tag_id), again);
    });
  }

  function attach(tag: TaskTag) {
    setError('');
    setLocalTags(items => items.some(item => item.task_tag_id === tag.task_tag_id) ? items : [...items, tag]);
  }

  function detach(tagId: number) {
    setError('');
    setLocalTags(items => items.filter(item => item.task_tag_id !== tagId));
  }

  async function addTag() {
    if (!tagName.trim() || tagSending.current) return;
    tagSending.current = true;
    setCreatingTag(true);
    try {
      attach(await onCreateTag(tagName.trim(), tagColor));
      setTagName('');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Не удалось создать тег');
    }
    finally { tagSending.current = false; setCreatingTag(false); }
  }

  async function sendComment() {
    if (taskId === undefined || !comment.trim() || commentSending.current) return;
    const text = comment.trim();
    commentSending.current = true;
    setCommentBusy(true);
    setCommentError('');
    try {
      const saved = await addTaskComment(taskId, text);
      setComments(items => [...items, saved]);
      setComment(current => current.trim() === text ? '' : current);
    } catch (reason) {
      setCommentError(reason instanceof Error ? reason.message : 'Не удалось отправить комментарий');
    } finally { commentSending.current = false; setCommentBusy(false); }
  }

  async function removeComment(id: number) {
    if (!window.confirm('Удалить комментарий?')) return;
    setCommentError('');
    try {
      await deleteTaskComment(id);
      setComments(items => items.filter(item => item.comment_id !== id));
    } catch (reason) {
      setCommentError(reason instanceof Error ? reason.message : 'Не удалось удалить комментарий');
    }
  }

  async function copyTaskLink() {
    if (!task) return;
    const url = new URL(location.pathname, location.origin);
    url.searchParams.set('task', String(task.task_id));
    try {
      await navigator.clipboard.writeText(url.href);
      setLinkCopied(true);
    } catch {
      setError('Не удалось скопировать ссылку. Её можно взять из адресной строки.');
    }
  }

  return (
    <ModalFrame className="task-modal-overlay" labelId="task-modal-heading" onClose={() => {
      if (tagsOpen) setTagsOpen(false);
      else close();
    }}>
      <div className="task-modal-container">
        <header className="task-modal-header">
          <div>
            <h2 id="task-modal-heading">{templateMode ? draft ? 'Редактор шаблона' : 'Новый шаблон' : task ? 'Редактор задачи' : 'Новая задача'}</h2>
            {task && <span className="task-editor-id">#{task.task_id}</span>}
          </div>
          <button type="button" className="icon-btn" onClick={close} disabled={busy} aria-label="Закрыть редактор"><X /></button>
        </header>
        <form className="task-editor-form" onSubmit={(event: FormEvent) => { event.preventDefault(); save(); }}>
          <div className={task ? 'task-editor-main with-comments' : 'task-editor-main'}>
            <div className="task-editor-fields">
              <label className="editor-label" htmlFor="task-title">Название</label>
              <input ref={titleRef} id="task-title" value={title} onChange={event => setTitle(event.target.value)} required maxLength={255} autoFocus />
              <div className="editor-field-pair">
                {!templateMode && <div>
                  <label className="editor-label" htmlFor="task-due">Срок</label>
                  <input id="task-due" type="date" value={due} onChange={event => setDue(event.target.value)} />
                </div>}
                <div>
                  <span className="editor-label">Приоритет</span>
                  <ColorChoice label="Приоритет" empty="Без приоритета" items={allPriorities.map(priorityLabel)}
                    value={priority} onChange={setPriority} />
                </div>
              </div>
              {REPEATS_ENABLED && !templateMode && <div className="editor-field-pair">
                <div>
                  <label className="editor-label" htmlFor="task-repeat">Повторение{task?.repeat_series_id ? ' всей серии' : ''}</label>
                  <select id="task-repeat" value={repeat} onChange={event => setRepeat(event.target.value as typeof repeat)}>
                    <option value="">Без повтора</option>
                    <option value="daily">Каждый день</option>
                    <option value="weekly">Каждую неделю</option>
                    <option value="monthly">Каждый месяц</option>
                  </select>
                </div>
              </div>}
              <div className="editor-tags">
                <span className="editor-label">Теги</span>
                <div className="editor-tag-row">
                  {selectedTags.map(tag => <span className="editor-tag" key={tag.task_tag_id}>
                    <ColorLabel {...tagLabel(tag)} />
                    <button type="button" className="icon-btn" aria-label={`Снять тег: ${tag.tag_text}`} disabled={tagsBusy || busy}
                      onClick={() => void detach(tag.task_tag_id)}><X /></button>
                  </span>)}
                  <button type="button" className="control-btn" aria-expanded={tagsOpen} disabled={busy || tagsBusy}
                    onClick={() => setTagsOpen(value => !value)}><Plus />Добавить тег</button>
                </div>
                {tagsOpen && <div className="editor-tag-selector">
                  {availableTags.length > 0 && <div className="editor-tag-options">
                    {availableTags.map(tag => <button type="button" key={tag.task_tag_id} className="control-btn" disabled={creatingTag}
                      onClick={event => {
                        const next = event.currentTarget.nextElementSibling ?? event.currentTarget.previousElementSibling;
                        if (next instanceof HTMLButtonElement) next.focus();
                        else tagNameRef.current?.focus();
                        attach(tag);
                      }}><ColorLabel {...tagLabel(tag)} /></button>)}
                  </div>}
                  <div className="new-tag-fields">
                    <label className="sr-only" htmlFor="new-tag-name">Название нового тега</label>
                    <input ref={tagNameRef} id="new-tag-name" placeholder="Название нового тега" value={tagName} maxLength={255}
                      onChange={event => setTagName(event.target.value)} onKeyDown={event => {
                        if (event.key === 'Enter' && !event.nativeEvent.isComposing) { event.preventDefault(); void addTag(); }
                      }} />
                    <label className="sr-only" htmlFor="new-tag-color">Цвет нового тега</label>
                    <input id="new-tag-color" type="color" value={tagColor} onChange={event => setTagColor(event.target.value)} />
                    <button type="button" className="control-btn" disabled={creatingTag || !tagName.trim()} onClick={() => void addTag()}>Создать тег</button>
                  </div>
                </div>}
              </div>
              <MarkdownEditor label="Описание" value={description} onChange={setDescription}
                placeholder="Описание задачи" rows={5} maxLength={10_000} defaultPreview={Boolean(description)} />
              <button type="button" className="editor-more" aria-expanded={more} onClick={() => setMore(value => !value)}>
                <ChevronDown />{templateMode ? 'Ссылка' : 'Ссылка и дата выполнения'}
              </button>
              {more && <div className="editor-field-pair">
                <div>
                  <label className="editor-label editor-redmine-label" htmlFor="task-link"><img src="/redmine.ico" alt="" />Ссылка на Redmine</label>
                  <input id="task-link" type="text" inputMode="url" value={link} maxLength={500} onChange={event => setLink(event.target.value)} />
                </div>
                {!templateMode && <div>
                  <label className="editor-label" htmlFor="task-closed">Выполнено</label>
                  <input id="task-closed" type="datetime-local" value={closed} onChange={event => setClosed(event.target.value)} />
                </div>}
              </div>}
            </div>
            {task && <section className="task-editor-comments" aria-labelledby="task-comments-heading">
              <h3 id="task-comments-heading">Комментарии <span>{comments.length}</span></h3>
              {commentsLoading ? <p role="status">Загружаем комментарии</p>
                : !comments.length && !commentError ? <p>Комментариев пока нет</p> : null}
              {comments.length > 0 && <ul className="editor-comments-list">
                {comments.map(item => <li key={item.comment_id}>
                  <div className="editor-comment-meta">
                    <time dateTime={item.created_at}>{parseAsLocalDate(item.created_at)?.toLocaleString('ru') ?? 'Дата неизвестна'}</time>
                    <button type="button" className="icon-btn" aria-label="Удалить комментарий" onClick={() => void removeComment(item.comment_id)}><Trash2 /></button>
                  </div>
                  <RenderedMarkdown text={item.text} className="markdown-preview" />
                </li>)}
              </ul>}
              <MarkdownEditor label="Комментарий" value={comment} onChange={setComment} placeholder="Текст комментария" rows={3} />
              {commentError && <p className="editor-error" role="alert">{commentError}</p>}
              <button type="button" className="control-btn" disabled={commentsLoading || commentBusy || !comment.trim()}
                onClick={() => void sendComment()}><Send />Отправить</button>
            </section>}
          </div>
          {error && <p className="editor-error editor-form-error" role="alert">{error}</p>}
          <footer className="task-editor-footer">
            <div className="editor-extra-actions">
              {task && <>
                <button type="button" className="icon-btn planner-pin" disabled={busy || tagsBusy}
                  title={pinned ? 'Открепить задачу' : 'Закрепить задачу'} aria-label={pinned ? 'Открепить задачу' : 'Закрепить задачу'}
                  aria-pressed={pinned} onClick={onPin}><Pin /></button>
                <button type="button" className="icon-btn" title="Скопировать ссылку" aria-label="Скопировать ссылку"
                  onClick={() => void copyTaskLink()}>{linkCopied ? <Check /> : <Link2 />}</button>
                <span className="sr-only" role="status">{linkCopied ? 'Ссылка скопирована' : ''}</span>
                <button type="button" className="icon-btn" disabled={busy || tagsBusy || commentBusy} title="Дублировать задачу" aria-label="Дублировать задачу"
                  onClick={() => { if (!changed || window.confirm('Дублировать сохранённую версию задачи?')) void runAction(() => onDuplicate(task)); }}><Copy /></button>
                <button type="button" className="icon-btn editor-delete" disabled={busy || tagsBusy || commentBusy} title="Удалить задачу" aria-label="Удалить задачу" onClick={() => void runAction(onDelete)}><Trash2 /></button>
              </>}
            </div>
            <div className="editor-save-actions">
              <button type="button" className="control-btn" onClick={close} disabled={busy}>Отмена</button>
              {task && task.task_status !== 2 && <button type="button" className="control-btn" onClick={() => save(false, true)}
                disabled={busy || tagsBusy || commentBusy}><Check />Выполнить</button>}
              {!task && !templateMode && <button type="button" className="control-btn" onClick={() => save(true)} disabled={busy}>Создать ещё</button>}
              <button type="submit" className="primary-btn" disabled={busy || tagsBusy || creatingTag || commentBusy}>{templateMode ? 'Сохранить шаблон' : task ? 'Сохранить' : 'Создать задачу'}</button>
            </div>
          </footer>
        </form>
      </div>
    </ModalFrame>
  );
}
