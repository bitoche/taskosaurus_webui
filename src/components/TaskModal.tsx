import React, { useState, useEffect, useRef, useCallback } from 'react';
import { CreateTaskDTO, Task, TaskComment, TaskTag, TaskPriority } from '../types';
import { fetchTaskComments, addTaskComment, deleteTaskComment } from '../api';
import { X, Send, Trash2, Plus, Tag, MessageSquare, FileText, Calendar, Check, Clock, Copy, Flag, Loader2 } from 'lucide-react';
import { MarkdownEditor, renderMarkdown } from './MarkdownEditor';
import { getContrastTextColor } from '../utils/color';
import { formatLocalDateTimeInput } from '../utils/taskDate';
import './TaskModal.css';

interface Props {
  task?: Task;
  defaultDate?: string;
  onSave: (taskData: CreateTaskDTO, tagIds: number[], continueCreating: boolean) => Promise<void>;
  onDuplicate: (task: Task) => Promise<void>;
  onDelete: () => void;
  onClose: () => void;
  allTags: TaskTag[];
  taskTags: TaskTag[];
  onAssignTag: (tagId: number) => void;
  onRemoveTag: (tagId: number) => void;
  onCreateTag: (tagText: string, tagColor: string) => Promise<TaskTag | void>;
  allPriorities?: TaskPriority[];
}

const TaskModal: React.FC<Props> = ({
  task, defaultDate, onSave, onDuplicate, onDelete, onClose,
  allTags, taskTags, onAssignTag, onRemoveTag, onCreateTag, allPriorities
}) => {
  const originalClosedDate = formatLocalDateTimeInput(task?.closed_dttm);
  const originalDueDate = task?.due_date?.slice(0, 10) ?? defaultDate ?? '';
  const [title, setTitle] = useState(task?.title ?? '');
  const [description, setDescription] = useState(task?.description ?? '');
  const [dueDate, setDueDate] = useState(originalDueDate);
  const [link, setLink] = useState(task?.link_to_taskmanager ?? '');
  const [closedDate, setClosedDate] = useState(originalClosedDate);
  const [showCompletionDate, setShowCompletionDate] = useState(Boolean(originalClosedDate));
  const [expandedDescription, setExpandedDescription] = useState(false);
  const [taskPriorityId, setTaskPriorityId] = useState(task?.task_priority_id ?? null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  // Комментарии
  const [comments, setComments] = useState<TaskComment[]>([]);
  const [newCommentText, setNewCommentText] = useState('');
  const [addingComment, setAddingComment] = useState(false);

  // Теги
  const [showTagSelector, setShowTagSelector] = useState(false);
  const [newTagText, setNewTagText] = useState('');
  const [newTagColor, setNewTagColor] = useState('#ff0000');
  const [creatingTag, setCreatingTag] = useState(false);
  const [draftTags, setDraftTags] = useState<TaskTag[]>([]);


  useEffect(() => {
    if (!task) return;
    let active = true;
    fetchTaskComments(task.task_id).then(items => {
      if (active) setComments(items);
    }).catch(console.error);
    return () => { active = false; };
  }, [task]);

  const hasChanges = title !== (task?.title ?? '')
    || description !== (task?.description ?? '')
    || dueDate !== originalDueDate
    || link !== (task?.link_to_taskmanager ?? '')
    || closedDate !== originalClosedDate
    || taskPriorityId !== (task?.task_priority_id ?? null)
    || draftTags.length > 0;

  const handleConfirmClose = useCallback(() => {
    if (!busy && (!hasChanges || window.confirm('Есть несохранённые изменения. Закрыть окно?'))) {
      onClose();
    }
  }, [busy, hasChanges, onClose]);

  // Закрытие по Escape с подтверждением
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (showTagSelector) {
          setShowTagSelector(false);
        } else {
          handleConfirmClose();
        }
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [showTagSelector, handleConfirmClose]);

  const activeTags = task ? taskTags : draftTags;

  const handleSelectTag = (tag: TaskTag) => {
    if (task) {
      onAssignTag(tag.task_tag_id);
    } else {
      if (!draftTags.some(t => t.task_tag_id === tag.task_tag_id)) {
        setDraftTags(prev => [...prev, tag]);
      }
    }
    setShowTagSelector(false);
  };

  const handleRemoveActiveTag = (tagId: number) => {
    if (task) {
      onRemoveTag(tagId);
    } else {
      setDraftTags(prev => prev.filter(t => t.task_tag_id !== tagId));
    }
  };

  const runTaskAction = async (action: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      await action();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не удалось сохранить задачу');
    } finally {
      setBusy(false);
    }
  };

  const save = (continueCreating = false, complete = false) => {
    if (!title.trim()) {
      setError('Введите название задачи');
      return;
    }

    return runTaskAction(() => {
      const data: CreateTaskDTO = {
        title: title.trim(),
        description: description.trim() || null,
        link_to_taskmanager: link.trim() || null,
        due_date: dueDate || null,
        task_priority_id: taskPriorityId,
      };
      if (complete) {
        data.closed_dttm = new Date().toISOString();
        data.task_status = 2;
      } else if (closedDate !== originalClosedDate) {
        data.closed_dttm = closedDate ? new Date(closedDate).toISOString() : null;
        if (!closedDate) data.task_status = 1;
      }
      return onSave(data, draftTags.map(tag => tag.task_tag_id), continueCreating);
    });
  };

  const handleAddComment = async () => {
    if (!task || !newCommentText.trim()) return;
    setAddingComment(true);
    try {
      await addTaskComment(task.task_id, newCommentText.trim());
      const updated = await fetchTaskComments(task.task_id);
      setComments(updated);
      setNewCommentText('');
    } catch (err) {
      console.error(err);
    } finally {
      setAddingComment(false);
    }
  };

  const handleDeleteComment = (commentId: number) => {
    if (window.confirm('Удалить комментарий?')) {
      const prevComments = comments;
      setComments(prev => prev.filter(c => c.comment_id !== commentId));
      deleteTaskComment(commentId).catch(err => {
        console.error('Failed to delete comment', err);
        setComments(prevComments);
      });
    }
  };

  const handleCreateTag = async () => {
    const text = newTagText.trim();
    if (!text || text.length > 255) return;
    setCreatingTag(true);
    try {
      const createdTag = await onCreateTag(text, newTagColor);
      setNewTagText('');
      setNewTagColor('#4a90d9');
      if (createdTag) {
        if (task) {
          onAssignTag(createdTag.task_tag_id);
        } else {
          setDraftTags(prev => [...prev, createdTag]);
        }
        setShowTagSelector(false);
      }
    } catch (err) {
      console.error(err);
    } finally {
      setCreatingTag(false);
    }
  };

  const cancelCreateTag = () => {
    setNewTagText('');
    setNewTagColor('#4a90d9');
  };

  // ==================== Вспомогательный компонент формы тега ====================
  const TagForm: React.FC<{
    value: string;
    onChange: (v: string) => void;
    color: string;
    onColorChange: (v: string) => void;
    onSave: () => void;
    onCancel: () => void;
    saving: boolean;
  }> = ({ value, onChange, color, onColorChange, onSave, onCancel, saving }) => {
    const inputRef = useRef<HTMLInputElement>(null);
    useEffect(() => { inputRef.current?.focus(); }, []);
    const handleKeyDown = (e: React.KeyboardEvent) => {
      if (e.key === 'Enter' && !saving) {
        e.preventDefault();
        onSave();
      }
      if (e.key === 'Escape') onCancel();
    };
    return (
      <div className="tag-editor-form">
        <input
          ref={inputRef}
          type="text"
          placeholder="Название тега"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={handleKeyDown}
          maxLength={255}
        />
        <label className="tag-color-input" title="Цвет">
          <input
            type="color"
            value={color}
            onChange={(e) => onColorChange(e.target.value)}
          />
          <span className="tag-color-swatch" style={{ backgroundColor: color }} />
        </label>
        <button
          type="button"
          className="tag-editor-btn tag-editor-btn-save"
          onClick={onSave}
          disabled={saving}
          title="Сохранить"
        >
          <Check size={16} />
        </button>
        <button
          type="button"
          className="tag-editor-btn tag-editor-btn-cancel"
          onClick={onCancel}
          title="Отмена"
        >
          <X size={16} />
        </button>
      </div>
    );
  };

  return (
    <div className="task-modal-overlay" onMouseDown={event => { if (event.target === event.currentTarget) handleConfirmClose(); }}>
      <div className="task-modal-container" role="dialog" aria-modal="true" aria-labelledby="task-modal-heading" onClick={(e) => e.stopPropagation()}>
        <div className="task-modal-header">
          <h3 id="task-modal-heading">{task ? `Редактирование задачи #${task.task_id}` : 'Новая задача'}</h3>
          <button className="task-modal-close" aria-label="Закрыть" onClick={handleConfirmClose} disabled={busy}>
            <X size={20} />
          </button>
        </div>

        <form onSubmit={(event) => { event.preventDefault(); void save(); }} className="task-modal-form">
          <div className={`task-modal-body${task ? ' task-modal-with-comments' : ''}`}>
            <div className="task-details">
              <div className="form-section">
                <div className="section-title">
                  <FileText size={18} />
                  <span>Основная информация</span>
                </div>
                <div className="form-group">
                  <label htmlFor="task-title">Название <span className="required">*</span></label>
                  <input id="task-title" type="text" value={title} onChange={(e) => setTitle(e.target.value)}
                    placeholder="Купить молоко" required maxLength={255} autoFocus />
                  {task && <div className="task-id-hint">ID задачи: #{task.task_id}</div>}
                </div>
                <div className="form-row">
                  <div className="form-group">
                    <label htmlFor="task-due-date">Планируемая дата</label>
                    <div className="input-icon">
                      <Calendar size={16} />
                      <input id="task-due-date" type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
                    </div>
                  </div>
                  <div className="form-group">
                    <label htmlFor="task-redmine-link">Ссылка Redmine</label>
                    <div className="input-icon">
                      <img src="/redmine.ico" width="16" height="16" alt="" />
                      <input id="task-redmine-link" type="text" value={link} onChange={(e) => setLink(e.target.value)}
                        placeholder="https://..." maxLength={500} />
                    </div>
                  </div>
                </div>
              <button
                type="button"
                className="task-more-fields"
                aria-expanded={showCompletionDate}
                aria-controls="task-extra-fields"
                onClick={() => setShowCompletionDate(shown => !shown)}
              >
                {showCompletionDate ? '▴ Скрыть дополнительные поля' : '▾ Показать больше'}
              </button>
              <div id="task-extra-fields" hidden={!showCompletionDate}>
                <div className="form-group task-completion-field">
                  <label htmlFor="task-completed-at">Дата выполнения</label>
                    <div className="input-icon">
                      <Clock size={16} />
                      <input id="task-completed-at" type="datetime-local" value={closedDate}
                        onChange={(e) => setClosedDate(e.target.value)} />
                    </div>
                  </div>
                </div>
              </div>

              <div className="task-classification">
                {/* Блок тегов */}
                <div className="form-section">
                  <div className="section-title">
                    <Tag size={18} />
                    <span>Теги</span>
                  </div>
                  <div className="tags-section">
                    <div className="current-tags">
                      {activeTags.length === 0 ? (
                        <div className="empty-hint">Нет тегов</div>
                      ) : (
                        activeTags.map(tag => {
                          const bg = tag.tag_color || '#4a90d9';
                          const fg = getContrastTextColor(bg);
                          return (
                            <div key={tag.task_tag_id} className="tag-chip" style={{ backgroundColor: bg, color: fg }}>
                              {tag.tag_text}
                              <button
                                type="button"
                                className="tag-remove"
                                style={{ color: fg }}
                                onClick={() => handleRemoveActiveTag(tag.task_tag_id)}
                                title="Удалить тег"
                              >
                                <X size={12} />
                              </button>
                            </div>
                          );
                        })
                      )}
                    </div>
                    <div className="tag-selector-wrapper">
                      <button
                        type="button"
                        className="add-tag-btn"
                        onClick={() => setShowTagSelector(!showTagSelector)}
                      >
                        <Plus size={14} /> Добавить тег
                      </button>
                      {showTagSelector && (
                        <div className="tag-selector-dropdown">
                          <div className="tag-list-select">
                            {allTags.filter(t => !activeTags.some(tt => tt.task_tag_id === t.task_tag_id)).map(tag => (
                              <div
                                key={tag.task_tag_id}
                                className="tag-option"
                                onClick={() => handleSelectTag(tag)}
                              >
                                <span className="tag-color-dot" style={{ backgroundColor: tag.tag_color }} />
                                {tag.tag_text}
                              </div>
                            ))}
                            {allTags.filter(t => !activeTags.some(tt => tt.task_tag_id === t.task_tag_id)).length === 0 && (
                              <div className="no-tags-msg">Все теги уже добавлены</div>
                            )}
                          </div>
                          <TagForm
                            value={newTagText}
                            onChange={setNewTagText}
                            color={newTagColor}
                            onColorChange={setNewTagColor}
                            onSave={handleCreateTag}
                            onCancel={cancelCreateTag}
                            saving={creatingTag}
                          />
                        </div>
                      )}
                    </div>
                  </div>
                </div>

                {/* Блок приоритетов */}
                <div className="form-section">
                  <div className="section-title">
                    <Flag size={18} />
                    <span>Приоритет</span>
                  </div>
                  <div className="priority-section">
                    <div className="priority-options">
                      <button
                        type="button"
                        className={`priority-option ${taskPriorityId === null ? 'selected' : ''}`}
                        onClick={() => setTaskPriorityId(null)}
                      >
                        <span className="priority-none-dot" />
                        Без приоритета
                      </button>
                      {allPriorities?.map(p => (
                        <button
                          key={p.priority_id}
                          type="button"
                          className={`priority-option ${taskPriorityId === p.priority_id ? 'selected' : ''}`}
                          onClick={() => setTaskPriorityId(p.priority_id)}
                          title={`Вес: ${p.priority_sorting_weight}`}
                        >
                          <span className="priority-dot" style={{ backgroundColor: p.priority_color }} />
                          {p.priority_name}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

              </div>
              <div className="form-group task-description">
                <button
                  type="button"
                  className="task-description-expand"
                  aria-expanded={expandedDescription}
                  onClick={() => setExpandedDescription(expanded => !expanded)}
                >
                  {expandedDescription ? 'Свернуть описание' : 'Расширить описание'}
                </button>
                <MarkdownEditor
                  label="Описание"
                  value={description}
                  onChange={setDescription}
                  placeholder="Подробности задачи... Поддерживается Markdown"
                  className={`task-description-editor${expandedDescription ? ' task-description-expanded' : ''}`}
                  defaultPreview={Boolean(description)}
                />
              </div>
            </div>

            {task && (
              <div className="form-section task-comments">
                <div className="section-title">
                  <MessageSquare size={18} />
                  <span>Комментарии ({comments.length})</span>
                </div>
                <div className="comments-section">
                  <div className="comments-list">
                    {comments.length === 0 ? (
                      <div className="empty-hint">Нет комментариев</div>
                    ) : (
                      comments.map(comment => (
                        <div key={comment.comment_id} className="comment-item">
                          <div 
                            className="comment-text"
                            dangerouslySetInnerHTML={{ __html: renderMarkdown(comment.text) }}
                          />
                          <div className="comment-meta">
                            <span>{new Date(comment.created_at).toLocaleString()}</span>
                            <button
                              type="button"
                              className="delete-comment-btn"
                              onClick={() => handleDeleteComment(comment.comment_id)}
                              title="Удалить комментарий"
                            >
                              <Trash2 size={12} />
                            </button>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                  <div className="new-comment">
                    <MarkdownEditor
                      value={newCommentText}
                      onChange={setNewCommentText}
                      placeholder="Напишите комментарий... Поддерживается Markdown"
                      rows={2}
                    />
                    <button
                      type="button"
                      className="send-comment-btn"
                      onClick={handleAddComment}
                      disabled={addingComment || !newCommentText.trim()}
                    >
                      {addingComment ? <Loader2 size={14} className="spin-loader" /> : <Send size={14} />}
                      <span>Отправить</span>
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>

          {error && <div className="task-modal-error" role="alert">{error}</div>}
          <div className="task-modal-footer">
            {task && (
              <button
                type="button"
                className="btn-secondary"
                disabled={busy}
                onClick={() => {
                  if (!hasChanges || window.confirm('Создать копию сохранённой задачи? Несохранённые изменения будут потеряны.')) {
                    void runTaskAction(() => onDuplicate(task));
                  }
                }}
              >
                <Copy size={16} /> Дублировать
              </button>
            )}
            {task && (
              <button type="button" className="btn-danger" onClick={onDelete} disabled={busy}>
                <Trash2 size={16} /> Удалить
              </button>
            )}
            <button type="button" className="btn-secondary task-modal-cancel" onClick={handleConfirmClose} disabled={busy}>
              Отмена
            </button>
            {task && task.task_status !== 2 && (
              <button type="button" className="btn-complete" onClick={() => save(false, true)} disabled={busy}>
                <Check size={16} /> Выполнено
              </button>
            )}
            {!task && (
              <button type="button" className="btn-secondary" onClick={() => save(true)} disabled={busy}>
                Создать и продолжить
              </button>
            )}
            <button type="submit" className="btn-primary" disabled={busy}>
              <Check size={16} /> {task ? 'Сохранить' : 'Создать'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

export default TaskModal;
