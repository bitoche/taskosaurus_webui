import { Edit, Plus, Trash2 } from 'lucide-react';
import { TaskPriority, TaskTag, TaskTemplate } from '../types';
import { ColorLabel, priorityLabel, tagLabel } from './Classification';

export default function TemplateList({ templates, tags, priorities, onUse, onEdit, onDelete }: {
  templates: TaskTemplate[];
  tags: TaskTag[];
  priorities: TaskPriority[];
  onUse: (template: TaskTemplate) => void;
  onEdit: (template: TaskTemplate) => void;
  onDelete: (template: TaskTemplate) => void;
}) {
  if (!templates.length) return <div className="template-empty">Создайте первый шаблон для задачи, которую часто заводите.</div>;
  return <div className="template-list">
    {templates.map(template => {
      const priority = priorities.find(item => item.priority_id === template.task_priority_id);
      const selectedTags = tags.filter(tag => template.tag_ids.includes(tag.task_tag_id));
      return <article className="template-card" key={template.template_id}>
        <div className="template-card-header">
          <h2>{template.title}</h2>
          <button type="button" className="icon-btn" aria-label={`Редактировать ${template.title}`} onClick={() => onEdit(template)}><Edit /></button>
          <button type="button" className="icon-btn" aria-label={`Удалить ${template.title}`} onClick={() => onDelete(template)}><Trash2 /></button>
        </div>
        {template.description && <p className="template-description">{template.description}</p>}
        {(priority || selectedTags.length > 0) && <div className="planner-labels">
          {priority && <ColorLabel {...priorityLabel(priority)} />}
          {selectedTags.map(tag => <ColorLabel key={tag.task_tag_id} {...tagLabel(tag)} />)}
        </div>}
        <button type="button" className="control-btn template-use" onClick={() => onUse(template)}><Plus />Создать задачу</button>
      </article>;
    })}
  </div>;
}
