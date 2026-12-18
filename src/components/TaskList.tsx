import React, { useMemo, useState, useCallback, useRef, useEffect } from 'react';
import { Task, TaskPriority, TaskTag } from '../types';
import {
  useReactTable,
  getCoreRowModel,
  getFilteredRowModel,
  getSortedRowModel,
  ColumnDef,
  SortingState,
  flexRender,
} from '@tanstack/react-table';
import { CheckCircle2, AlertCircle, Gauge, Search, Edit, Trash2, X } from 'lucide-react';
import { getCompletionDiff, parseAsLocalDate } from '../utils/taskDate';
import { ColorLabel, priorityLabel, tagLabel } from './Classification';
import RedmineLink from './RedmineLink';
import { ListPager, PageSize, PageSizeSelect, useListPage } from './ListPagination';
import './TaskList.css';

interface Props {
  tasks: Task[];
  taskTagsMap: Map<number, TaskTag[]>;
  onTaskClick: (task: Task) => void;
  onToggleStatus: (taskId: number, newStatus: number) => void;
  onEditTask: (task: Task) => void;
  onDeleteTask: (task: Task) => void;
  onMoveSelected: (tasks: Task[], due: string) => Promise<number[]>;
  search: string;
  onSearch: (value: string) => void;
  filterKey: string;
  pageSize: PageSize;
  onPageSize: (size: PageSize) => void;
  pending: ReadonlySet<number>;
  priorities: TaskPriority[];
  today: string;
}

type TaskRowData = Task & {
  isCompleted: boolean;
  overdue: number;
  overdueClosed: number;
  earlyClosed: number;
};

const COLUMN_MIN_SIZES: Record<string, number> = {
  title: 200,
  created_at: 155,
  due_date: 180,
  link: 80,
  task_status: 115,
  closed_dttm: 175,
  actions: 115,
};

const DEFAULT_COLUMN_SIZES: Record<string, number> = {
  created_at: 155,
  due_date: 180,
  link: 80,
  task_status: 115,
  closed_dttm: 175,
  actions: 115,
};

const RESIZABLE_DIVIDERS: Record<string, 'created_at' | 'due_date' | 'task_status' | 'closed_dttm'> = {
  title: 'created_at',        // Левая грань "Дата создания" (граница между Название и Дата создания)
  created_at: 'due_date',     // Левая грань "Планируемая дата" (граница между Дата создания и Планируемая дата)
  link: 'task_status',
  task_status: 'closed_dttm',
};

const TaskList: React.FC<Props> = ({
  tasks,
  taskTagsMap,
  onTaskClick,
  onToggleStatus,
  onEditTask,
  onMoveSelected,
  search: globalFilter,
  onSearch: setGlobalFilter,
  filterKey,
  pageSize,
  onPageSize,
  onDeleteTask,
  pending,
  priorities,
  today,
}) => {
  const tableWrapperRef = useRef<HTMLDivElement>(null);
  const priorityMap = useMemo(() => new Map(priorities.map(priority => [priority.priority_id, priority])), [priorities]);
  const [wrapperWidth, setWrapperWidth] = useState<number>(() => {
    if (typeof window !== 'undefined') {
      return Math.max(800, window.innerWidth - 64);
    }
    return 1000;
  });

  useEffect(() => {
    const el = tableWrapperRef.current;
    if (!el) return;

    const update = () => {
      if (el.clientWidth > 0) {
        setWrapperWidth(el.clientWidth);
      }
    };

    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const [selection, setSelection] = useState<ReadonlySet<number>>(new Set());
  const [bulkDate, setBulkDate] = useState(today);
  const [moving, setMoving] = useState(false);
  const [sorting, setSorting] = useState<SortingState>([
    { id: 'task_status', desc: false },
    { id: 'due_date', desc: false },
  ]);

  // Восстановление сохраненных размеров колонок из localStorage
  const [columnWidths, setColumnWidths] = useState<Record<string, number>>(() => {
    try {
      const saved = localStorage.getItem('taskList_columnWidths_v5');
      if (saved) {
        return { ...DEFAULT_COLUMN_SIZES, ...JSON.parse(saved) };
      }
    } catch {}
    return { ...DEFAULT_COLUMN_SIZES };
  });

  const [isResizingCol, setIsResizingCol] = useState<string | null>(null);
  const stopResize = useRef<() => void>();
  useEffect(() => () => stopResize.current?.(), []);

  const nonTitleTotal = useMemo(() => {
    return (
      (columnWidths.created_at ?? 155) +
      (columnWidths.due_date ?? 180) +
      (columnWidths.link ?? 80) +
      (columnWidths.task_status ?? 115) +
      (columnWidths.closed_dttm ?? 175) +
      (columnWidths.actions ?? 115)
    );
  }, [columnWidths]);

  // Заголовок "Название" занимает всё оставшееся место, чтобы таблица всегда занимала ровно 100% ширины
  const titleWidth = useMemo(() => {
    return Math.max(200, wrapperWidth - nonTitleTotal);
  }, [wrapperWidth, nonTitleTotal]);

  const totalTableWidth = titleWidth + nonTitleTotal;

  const getColWidth = useCallback(
    (colId: string): number => {
      if (colId === 'title') return titleWidth;
      return columnWidths[colId] ?? DEFAULT_COLUMN_SIZES[colId] ?? 100;
    },
    [titleWidth, columnWidths]
  );

  const handleResizeStart = useCallback(
    (targetCol: 'created_at' | 'due_date' | 'task_status' | 'closed_dttm', e: React.MouseEvent | React.TouchEvent) => {
      e.preventDefault();
      e.stopPropagation();
      stopResize.current?.();

      const startX = 'touches' in e ? e.touches[0].clientX : e.clientX;
      const startWidth = columnWidths[targetCol] ?? DEFAULT_COLUMN_SIZES[targetCol];
      const minWidth = COLUMN_MIN_SIZES[targetCol];

      // Ограничение: "Название" не может сжаться меньше 200px
      const currentTitleWidth = Math.max(200, wrapperWidth - nonTitleTotal);
      const maxExpand = Math.max(0, currentTitleWidth - 200);
      const maxWidth = startWidth + maxExpand;

      setIsResizingCol(targetCol);

      const onMove = (moveEvent: MouseEvent | TouchEvent) => {
        const currentX = 'touches' in moveEvent ? moveEvent.touches[0].clientX : moveEvent.clientX;
        const deltaX = currentX - startX;
        // Тянем левую границу влево (deltaX < 0) -> целевой столбец расширяется влево,
        // правая граница и все столбцы правее остаются на месте!
        // Тянем вправо (deltaX > 0) -> целевой столбец сжимается (до minWidth).
        let newWidth = Math.round(startWidth - deltaX);
        if (newWidth < minWidth) newWidth = minWidth;
        if (newWidth > maxWidth) newWidth = maxWidth;

        setColumnWidths((prev) => {
          const next = { ...prev, [targetCol]: newWidth };
          try {
            localStorage.setItem('taskList_columnWidths_v5', JSON.stringify(next));
          } catch {}
          return next;
        });
      };

      const onEnd = () => {
        window.removeEventListener('mousemove', onMove);
        window.removeEventListener('mouseup', onEnd);
        window.removeEventListener('touchmove', onMove);
        window.removeEventListener('touchend', onEnd);
        window.removeEventListener('touchcancel', onEnd);
        stopResize.current = undefined;
        setIsResizingCol(null);
      };

      window.addEventListener('mousemove', onMove);
      window.addEventListener('mouseup', onEnd);
      window.addEventListener('touchmove', onMove, { passive: false });
      window.addEventListener('touchend', onEnd);
      window.addEventListener('touchcancel', onEnd);
      stopResize.current = onEnd;
    },
    [columnWidths, wrapperWidth, nonTitleTotal]
  );

  const data = useMemo<TaskRowData[]>(() => {
    const todayUtc = Date.parse(today);

    return tasks.map((task) => {
      const isCompleted = task.task_status === 2;
      let overdue = 0;

      let dueUtc: number | null = null;
      if (task.due_date) {
        const parts = task.due_date.split('-');
        if (parts.length === 3) {
          dueUtc = Date.UTC(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
        }
      }

      if (dueUtc !== null && !isCompleted) {
        const diffDays = Math.floor((todayUtc - dueUtc) / (1000 * 60 * 60 * 24));
        overdue = diffDays > 0 ? diffDays : 0;
      }

      let overdueClosed = 0;
      let earlyClosed = 0;
      if (isCompleted && dueUtc !== null && task.closed_dttm) {
        const diff = getCompletionDiff(task.due_date, task.closed_dttm);
        overdueClosed = diff.overdueClosed;
        earlyClosed = diff.earlyClosed;
      }
      return { ...task, isCompleted, overdue, overdueClosed, earlyClosed };
    });
  }, [tasks, today]);

  const columns = useMemo<ColumnDef<TaskRowData>[]>(
    () => [
      {
        accessorKey: 'title',
        header: 'Название',
        minSize: 200,
        sortingFn: 'alphanumeric',
        meta: {
          className: 'task-title-td',
        },
        cell: (info) => {
          const task = info.row.original;
          const priority = task.task_priority_id == null ? undefined : priorityMap.get(task.task_priority_id);
          const tags = taskTagsMap.get(task.task_id) ?? [];
          return (
            <span className="task-title-cell" title={task.description || task.title}>
              <span className="task-id-badge">#{task.task_id}</span>
              <span className="task-title-details">
                <span className="task-title-text">{info.getValue() as string}</span>
                <span className="table-labels">
                  {priority && <ColorLabel {...priorityLabel(priority)} />}
                  {tags.map(tag => <ColorLabel key={tag.task_tag_id} {...tagLabel(tag)} />)}
                </span>
              </span>
            </span>
          );
        },
      },
      {
        id: 'created_at',
        accessorFn: (row) => parseAsLocalDate(row.created_at)?.getTime(),
        header: 'Дата создания',
        size: 155,
        minSize: 155,
        enableResizing: true,
        sortUndefined: 'last',
        sortingFn: 'basic',
        cell: (info) => {
          const createdAt = info.row.original.created_at;
          const formatted = parseAsLocalDate(createdAt)?.toLocaleDateString('ru') ?? '—';
          return (
            <div className="task-created-cell" title={createdAt || 'Нет даты'}>
              {formatted}
            </div>
          );
        },
      },
      {
        id: 'due_date',
        accessorFn: (row) => row.due_date ?? undefined,
        header: 'Планируемая дата',
        size: 180,
        minSize: 180,
        enableResizing: true,
        sortUndefined: 'last',
        sortingFn: 'alphanumeric',
        meta: {
          className: 'task-date-td',
          thClassName: 'task-th-date',
        },
        cell: (info) => {
          const dueDate = info.getValue() as string | undefined;
          const { overdue, overdueClosed, earlyClosed, isCompleted } = info.row.original;
          const formatted = dueDate ? new Date(dueDate + 'T00:00:00').toLocaleDateString('ru-RU') : '—';

          let dueDateState: 'overdue' | 'overdueClosed' | 'earlyClosed' | 'normal' | null = null;
          let tooltipText = '';
          if (overdue > 0 && !isCompleted) {
            dueDateState = 'overdue';
            tooltipText = `Просрочена на ${overdue} дн.`;
          } else if (overdueClosed > 0 && isCompleted) {
            dueDateState = 'overdueClosed';
            tooltipText = `Закрыта с опозданием на ${overdueClosed} дн.`;
          } else if (earlyClosed > 0 && isCompleted) {
            dueDateState = 'earlyClosed';
            tooltipText = `Закрыта с опережением на ${earlyClosed} дн.`;
          }

          return (
            <div className="task-date-cell" title={dueDate || 'Нет даты'}>
              {dueDate ? (
                <div
                  className={`date-badge ${dueDateState === 'overdue' ? 'date-badge-overdue' : ''} ${
                    dueDateState === 'overdueClosed' ? 'date-badge-overdue-closed' : ''
                  } ${dueDateState === 'earlyClosed' ? 'date-badge-early-closed' : ''}`}
                  title={tooltipText || dueDate}
                >
                  {dueDateState === 'overdue' && (
                    <span className="date-badge-icon">
                      <AlertCircle size={14} />
                      {overdue}
                    </span>
                  )}
                  {dueDateState === 'overdueClosed' && (
                    <span className="date-badge-icon date-badge-icon-closed">
                      <Gauge size={14} />
                      {overdueClosed}
                    </span>
                  )}
                  {dueDateState === 'earlyClosed' && (
                    <span className="date-badge-icon date-badge-icon-closed">
                      <Gauge size={14} />
                      {earlyClosed}
                    </span>
                  )}
                  <span className="date-badge-text">{formatted}</span>
                </div>
              ) : (
                <span className="date-placeholder">—</span>
              )}
            </div>
          );
        },
      },
      {
        id: 'link',
        header: 'Ссылка',
        size: 80,
        minSize: 80,
        enableSorting: false,
        enableResizing: false,
        meta: {
          className: 'task-link-td',
          thClassName: 'task-th-link',
        },
        cell: (info) => <RedmineLink value={info.row.original.link_to_taskmanager} />,
      },
      {
        accessorKey: 'task_status',
        header: 'Статус',
        size: 115,
        minSize: 115,
        enableResizing: true,
        sortingFn: 'basic',
        meta: {
          className: 'task-status-td',
          thClassName: 'task-th-status',
        },
        cell: (info) => {
          const task = info.row.original;
          const isCompleted = task.isCompleted;
          return (
            <div className="task-status-cell">
              <span className={`task-status-label ${isCompleted ? 'status-label-completed' : 'status-label-active'}`}>
                {isCompleted ? 'Выполнена' : 'Активна'}
              </span>
            </div>
          );
        },
      },
      {
        id: 'closed_dttm',
        accessorFn: (row) => parseAsLocalDate(row.closed_dttm)?.getTime(),
        header: 'Дата выполнения',
        size: 175,
        minSize: 175,
        enableResizing: true,
        sortUndefined: 'last',
        sortingFn: 'basic',
        cell: (info) => {
          const closedDttm = info.row.original.closed_dttm;
          const formatted = parseAsLocalDate(closedDttm)?.toLocaleDateString('ru-RU') ?? '—';
          return (
            <div className="task-closed-cell" title={closedDttm || 'Нет даты завершения'}>
              {formatted}
            </div>
          );
        },
      },
      {
        id: 'actions',
        header: 'Действия',
        size: 115,
        minSize: 115,
        enableSorting: false,
        enableResizing: false,
        cell: (info) => {
          const task = info.row.original;
          const isCompleted = task.isCompleted;
          return (
            <div className="task-actions-group">
              <button
                className="status-toggle-btn-list"
                disabled={pending.has(task.task_id)}
                onClick={(e) => {
                  e.stopPropagation();
                  const newStatus = isCompleted ? 1 : 2;
                  onToggleStatus(task.task_id, newStatus);
                }}
                title={isCompleted ? 'Отметить как невыполненную' : 'Отметить как выполненную'}
              >
                <CheckCircle2
                  size={18}
                  className={isCompleted ? 'status-icon completed' : 'status-icon incomplete'}
                />
              </button>
              <button
                className="edit-btn-list"
                disabled={pending.has(task.task_id)}
                onClick={(e) => {
                  e.stopPropagation();
                  onEditTask(task);
                }}
                title="Редактировать задачу"
              >
                <Edit size={16} />
              </button>
              <button
                className="delete-btn-list"
                disabled={pending.has(task.task_id)}
                onClick={(e) => {
                  e.stopPropagation();
                  onDeleteTask(task);
                }}
                title="Удалить задачу"
              >
                <Trash2 size={16} />
              </button>
            </div>
          );
        },
      },
    ],
    [taskTagsMap, priorityMap, onToggleStatus, onEditTask, onDeleteTask, pending]
  );

  // Глобальный фильтр: поиск по всем полям задачи + поиск по id с # и без него
  const globalFilterFn = useCallback(
    (row: any, _columnId: string, filterValue: string) => {
      const search = (filterValue ?? '').trim().toLowerCase();
      if (!search) return true;

      const task = row.original as TaskRowData;
      const taskIdStr = String(task.task_id ?? '');
      const taskIdHash = `#${taskIdStr}`;
      const searchWithoutHash = search.replace(/^#\s*/, '');

      // 1. Поиск по номеру ID (с # и без #)
      if (searchWithoutHash && taskIdStr.includes(searchWithoutHash)) {
        return true;
      }
      if (taskIdHash.toLowerCase().includes(search)) {
        return true;
      }

      // 2. Теги задачи
      const tags = taskTagsMap.get(task.task_id) || [];
      if (tags.some((t) => t.tag_text.toLowerCase().includes(search))) {
        return true;
      }

      // 3. Текстовые поля задачи
      const fields = [
        task.title ?? '',
        task.description ?? '',
        task.link_to_taskmanager ?? '',
        task.due_date ?? '',
        task.closed_dttm ?? '',
        task.task_status != null ? String(task.task_status) : '',
        task.task_status === 2 ? 'выполнена' : 'активна',
        String(task.task_priority_id ?? ''),
        priorityMap.get(task.task_priority_id ?? 0)?.priority_name ?? '',
      ];

      return fields.some((f) => String(f).toLowerCase().includes(search));
    },
    [taskTagsMap, priorityMap]
  );

  const table = useReactTable({
    data,
    columns,
    state: {
      sorting,
      globalFilter,
    },
    onSortingChange: setSorting,
    enableMultiSort: true,
    enableSorting: true,
    getCoreRowModel: getCoreRowModel(),
    getFilteredRowModel: getFilteredRowModel(),
    getSortedRowModel: getSortedRowModel(),
    globalFilterFn,
  });

  const rows = table.getRowModel().rows;
  const rowCount = rows.length;
  const totalCount = tasks.length;
  const selectedTasks = rows.map(row => row.original).filter(task => selection.has(task.task_id));
  const page = useListPage(rowCount, pageSize, JSON.stringify([filterKey, globalFilter, sorting]));

  async function moveSelection(event: React.FormEvent) {
    event.preventDefault();
    if (moving || !bulkDate || !selectedTasks.length) return;
    setMoving(true);
    try {
      const moved = new Set(await onMoveSelected(selectedTasks, bulkDate));
      setSelection(current => new Set([...current].filter(id => !moved.has(id))));
    } finally {
      setMoving(false);
    }
  }

  return (
    <div className="task-list-container">
      <div className="task-list-header">
        <div className="task-list-title-wrap">
          <span className="task-list-count-badge" aria-live="polite">
            {globalFilter ? `${rowCount} из ${totalCount}` : totalCount}
          </span>
        </div>
        <div className="task-list-search">
          <Search size={16} className="task-list-search-icon" />
          <input
            type="text"
            aria-label="Поиск задач"
            placeholder="Поиск задач"
            value={globalFilter ?? ''}
            onChange={(e) => setGlobalFilter(e.target.value)}
          />
          {globalFilter && (
            <button
              type="button"
              className="task-list-search-clear"
              onClick={() => setGlobalFilter('')}
              title="Очистить поиск"
            >
              <X size={14} />
            </button>
          )}
        </div>
        <label className="mobile-task-sort">
          <span className="sr-only">Сортировка задач</span>
          <select value={sorting[0]?.id ?? ''} onChange={event => {
            const id = event.target.value;
            setSorting(id ? [{ id, desc: id === 'created_at' || id === 'closed_dttm' }] : []);
          }}>
            <option value="">Без сортировки</option>
            <option value="task_status">По статусу</option>
            <option value="title">По названию</option>
            <option value="due_date">По сроку</option>
            <option value="created_at">По дате создания</option>
            <option value="closed_dttm">По дате выполнения</option>
          </select>
        </label>
        <PageSizeSelect label="Задач на странице" value={pageSize} onChange={onPageSize} />
      </div>
      {selectedTasks.length > 0 && <form className="task-list-bulk" onSubmit={event => void moveSelection(event)}>
        <span>Выбрано {selectedTasks.length}</span>
        <label>Новый срок <input type="date" value={bulkDate} required disabled={moving}
          onChange={event => setBulkDate(event.target.value)} /></label>
        <button type="submit" className="control-btn" disabled={moving || selectedTasks.some(task => pending.has(task.task_id))}>Перенести</button>
        <button type="button" className="control-btn" disabled={moving} onClick={() => setSelection(new Set())}>Снять выделение</button>
      </form>}

      <div className="task-list-table-wrapper" ref={tableWrapperRef} tabIndex={0} role="region" aria-label="Таблица задач">
        <table
          className="task-list-table"
          style={{
            width: totalTableWidth > wrapperWidth ? `${totalTableWidth}px` : '100%',
            minWidth: '100%',
          }}
        >
          <colgroup>
            {table.getVisibleLeafColumns().map((column) => (
              <col
                key={column.id}
                style={{
                  width: `${getColWidth(column.id)}px`,
                }}
              />
            ))}
          </colgroup>
          <thead>
            {table.getHeaderGroups().map((headerGroup) => (
              <tr key={headerGroup.id}>
                {headerGroup.headers.map((header) => {
                  const canSort = header.column.getCanSort();
                  const isSorted = header.column.getIsSorted();
                  const meta = header.column.columnDef.meta as { thClassName?: string } | undefined;
                  const resizableTarget = RESIZABLE_DIVIDERS[header.column.id];

                  return (
                    <th
                      key={header.id}
                      colSpan={header.colSpan}
                      scope="col"
                      aria-sort={isSorted ? isSorted === 'asc' ? 'ascending' : 'descending' : undefined}
                      style={{ width: `${getColWidth(header.column.id)}px` }}
                      className={`task-th ${canSort ? 'sortable' : ''} ${meta?.thClassName || ''}`}
                    >
                      {canSort ? <button type="button" className="th-content" onClick={header.column.getToggleSortingHandler()}
                        title="Сортировать. Shift добавляет столбец">
                        {flexRender(header.column.columnDef.header, header.getContext())}
                          <span className="sort-indicator" aria-hidden="true">
                            {{
                              asc: ' ↑',
                              desc: ' ↓',
                            }[isSorted as string] ?? ' ↕'}
                          </span>
                      </button> : <span className="th-content">{flexRender(header.column.columnDef.header, header.getContext())}</span>}
                      {resizableTarget && (
                        <div
                          onMouseDown={(e) => handleResizeStart(resizableTarget, e)}
                          onTouchStart={(e) => handleResizeStart(resizableTarget, e)}
                          onClick={(e) => e.stopPropagation()}
                          className={`resizer ${isResizingCol === resizableTarget ? 'isResizing' : ''}`}
                          title="Потяните для изменения размера (левая граница столбца)"
                        />
                      )}
                    </th>
                  );
                })}
              </tr>
            ))}
          </thead>
          <tbody>
            {rowCount === 0 ? (
              <tr>
                <td colSpan={columns.length} className="no-tasks">
                  Задачи не найдены
                </td>
              </tr>
            ) : (
              rows.slice(page.start, page.end).map((row) => (
                <tr
                  key={row.id}
                  className={`task-row ${row.original.isCompleted ? 'completed-row' : ''}`}
                >
                  {row.getVisibleCells().map((cell) => {
                    const meta = cell.column.columnDef.meta as { className?: string } | undefined;
                    return (
                      <td
                        key={cell.id}
                        className={meta?.className || ''}
                        data-column={cell.column.id}
                        style={{ width: `${getColWidth(cell.column.id)}px` }}
                      >
                        {cell.column.id === 'title' ? <div className="task-title-actions">
                          <input type="checkbox" aria-label={`Выбрать: ${row.original.title}`}
                            checked={selection.has(row.original.task_id)} disabled={moving || pending.has(row.original.task_id)}
                            onChange={event => {
                              const checked = event.target.checked;
                              const id = row.original.task_id;
                              setSelection(current => {
                                const next = new Set(current);
                                if (checked) next.add(id);
                                else next.delete(id);
                                return next;
                              });
                            }} />
                          <button type="button" className="task-row-link"
                            aria-label={`Показать в календаре: ${row.original.title}`} onClick={() => onTaskClick(row.original)}>
                            {flexRender(cell.column.columnDef.cell, cell.getContext())}
                          </button>
                        </div> : flexRender(cell.column.columnDef.cell, cell.getContext())}
                      </td>
                    );
                  })}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
      <ListPager label="Страницы всех задач" page={page} />
    </div>
  );
};

export default TaskList;
