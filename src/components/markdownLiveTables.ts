import { isolateHistory, redo, undo } from '@codemirror/commands';
import { syntaxTree } from '@codemirror/language';
import { EditorState, StateField, type Range } from '@codemirror/state';
import { Decoration, EditorView, WidgetType } from '@codemirror/view';
import { renderMarkdownTable } from './renderMarkdown';
import { decodeTableCell, editTableCell, editTableColumn, editTableRow, encodeTableCell, readTableSource } from './markdownTableSource';

type CellPosition = { row: number; column: number };
type TableAction = 'add-row' | 'delete-row' | 'add-column' | 'delete-column';
const editors = new WeakMap<HTMLElement, InteractiveTable>();

class TableWidget extends WidgetType {
  readonly source;

  constructor(readonly from: number, readonly raw: string, readonly html: string) {
    super();
    this.source = readTableSource(raw);
  }

  eq(other: TableWidget) {
    return this.from === other.from && this.raw === other.raw;
  }

  toDOM(view: EditorView) {
    const editor = new InteractiveTable(view, this);
    editors.set(editor.root, editor);
    return editor.root;
  }

  updateDOM(dom: HTMLElement) {
    const editor = editors.get(dom);
    if (!editor) return false;
    editor.update(this);
    return true;
  }
}

class InteractiveTable {
  readonly root: HTMLDivElement;
  private readonly content: HTMLDivElement;
  private readonly menu: HTMLDetailsElement;
  private readonly context: HTMLSpanElement;
  private readonly buttons = new Map<TableAction, HTMLButtonElement>();
  private selected: CellPosition = { row: 0, column: 0 };
  private editing: (CellPosition & { input: HTMLTextAreaElement; firstChange: boolean }) | null = null;
  private widget: TableWidget;

  constructor(private readonly view: EditorView, widget: TableWidget) {
    this.widget = widget;
    const doc = view.dom.ownerDocument;
    this.root = doc.createElement('div');
    this.root.className = 'md-live-table';
    this.root.dataset.tableFrom = String(widget.from);
    this.root.setAttribute('role', 'group');
    this.root.setAttribute('aria-label', 'Таблица Markdown');
    this.menu = doc.createElement('details');
    this.menu.className = 'md-table-menu';
    const summary = doc.createElement('summary');
    summary.textContent = 'Строки и столбцы';
    const actions = doc.createElement('div');
    actions.className = 'md-table-actions';
    this.context = doc.createElement('span');
    this.context.className = 'md-table-context';
    actions.append(this.context);
    for (const [action, label] of [
      ['add-row', 'Добавить строку'],
      ['delete-row', 'Удалить строку'],
      ['add-column', 'Добавить столбец'],
      ['delete-column', 'Удалить столбец'],
    ] as const) {
      const button = doc.createElement('button');
      button.type = 'button';
      button.className = 'control-btn';
      button.textContent = label;
      button.addEventListener('click', () => this.changeStructure(action));
      this.buttons.set(action, button);
      actions.append(button);
    }
    this.menu.append(summary, actions);
    this.menu.addEventListener('keydown', event => {
      if (event.key === 'Escape' && this.menu.open) {
        event.preventDefault();
        event.stopPropagation();
        this.menu.open = false;
        summary.focus();
      }
    });
    this.content = doc.createElement('div');
    this.content.className = 'md-table-content';
    this.content.innerHTML = widget.html;
    this.root.append(this.menu, this.content);
    this.prepareCells();
    this.select(this.selected);
    this.content.addEventListener('click', event => {
      if (!(event.target instanceof Element) || event.target.closest('textarea')) return;
      const cell = event.target.closest<HTMLTableCellElement>('td, th');
      if (cell) {
        if (event.target.closest('a') && (event.ctrlKey || event.metaKey)) return;
        event.preventDefault();
        this.openCell(this.position(cell));
      }
    });
    this.content.addEventListener('focusin', event => {
      if (event.target instanceof HTMLTableCellElement) this.select(this.position(event.target));
    });
    this.content.addEventListener('keydown', event => this.handleCellKey(event));
    this.root.addEventListener('keydown', event => this.handleHistoryKey(event));
  }

  private get table() {
    return this.content.querySelector('table')!;
  }

  private cell(position: CellPosition) {
    return this.table.rows[position.row]?.cells[position.column];
  }

  private position(cell: HTMLTableCellElement): CellPosition {
    return { row: (cell.parentElement as HTMLTableRowElement).rowIndex, column: cell.cellIndex };
  }

  private cellSource({ row, column }: CellPosition) {
    return this.widget.source.rows[row]?.[column] ?? '';
  }

  private prepareCells() {
    for (const row of this.table.rows) {
      for (const cell of row.cells) {
        cell.tabIndex = -1;
        cell.setAttribute('title', 'Нажмите для редактирования');
      }
    }
  }

  private select(position: CellPosition) {
    const previous = this.cell(this.selected);
    if (previous) { previous.tabIndex = -1; previous.removeAttribute('data-selected'); }
    this.selected = position;
    const cell = this.cell(position);
    if (cell) { cell.tabIndex = 0; cell.setAttribute('data-selected', ''); }
    this.context.textContent = `${position.row === 0 ? 'Заголовок' : `Строка ${position.row}`} · столбец ${position.column + 1}`;
    this.buttons.get('delete-row')!.disabled = position.row === 0;
    this.buttons.get('delete-column')!.disabled = this.widget.source.alignment.length === 1;
  }

  update(widget: TableWidget) {
    const old = this.widget;
    this.widget = widget;
    this.root.dataset.tableFrom = String(widget.from);
    if (old.raw === widget.raw) return;
    const fresh = this.root.ownerDocument.createElement('div');
    fresh.innerHTML = widget.html;
    const newTable = fresh.querySelector('table')!;
    if (this.table.rows.length !== newTable.rows.length || this.table.rows[0].cells.length !== newTable.rows[0].cells.length) {
      this.editing = null;
      this.content.replaceChildren(...fresh.childNodes);
      this.prepareCells();
      this.select({
        row: Math.min(this.selected.row, this.table.rows.length - 1),
        column: Math.min(this.selected.column, this.table.rows[0].cells.length - 1),
      });
      return;
    }
    for (const row of newTable.rows) {
      for (const next of row.cells) {
        const position = this.position(next);
        const cell = this.cell(position)!;
        cell.style.textAlign = next.style.textAlign;
        const align = next.getAttribute('align');
        if (align) cell.setAttribute('align', align);
        else cell.removeAttribute('align');
        if (this.editing?.row === position.row && this.editing.column === position.column) {
          const input = this.editing.input;
          if (encodeTableCell(input.value).trim() !== this.cellSource(position)) {
            input.value = decodeTableCell(this.cellSource(position));
          }
          this.resizeInput(input);
        } else if (cell.innerHTML !== next.innerHTML) {
          cell.innerHTML = next.innerHTML;
        }
      }
    }
  }

  private apply(raw: string, structural = false) {
    const { from, raw: old } = this.widget;
    if (old === raw) return true;
    if (this.view.state.sliceDoc(from, from + old.length) !== old || renderMarkdownTable(raw) === null) return false;
    let start = 0;
    while (start < old.length && start < raw.length && old[start] === raw[start]) start++;
    let end = 0;
    while (end < old.length - start && end < raw.length - start
      && old[old.length - end - 1] === raw[raw.length - end - 1]) end++;
    const firstCellChange = this.editing?.firstChange;
    this.view.dispatch({
      changes: { from: from + start, to: from + old.length - end, insert: raw.slice(start, raw.length - end) },
      selection: { anchor: from },
      annotations: structural ? isolateHistory.of('full') : firstCellChange ? isolateHistory.of('before') : undefined,
      userEvent: 'input.type',
    });
    const applied = this.view.state.sliceDoc(from, from + raw.length) === raw;
    if (applied && this.editing) this.editing.firstChange = false;
    return applied;
  }

  private resizeInput(input: HTMLTextAreaElement) {
    input.style.height = 'auto';
    input.style.height = `${input.scrollHeight}px`;
    this.view.requestMeasure();
  }

  private finishCell() {
    const active = this.editing;
    if (!active) return;
    this.editing = null;
    const cell = this.cell(active);
    if (!cell?.contains(active.input)) return;
    const fresh = this.root.ownerDocument.createElement('div');
    fresh.innerHTML = this.widget.html;
    const rendered = fresh.querySelector('table')?.rows[active.row]?.cells[active.column];
    if (rendered) cell.innerHTML = rendered.innerHTML;
    this.view.requestMeasure();
  }

  private openCell(position: CellPosition) {
    if (this.editing?.row === position.row && this.editing.column === position.column) {
      this.editing.input.focus();
      return;
    }
    this.finishCell();
    this.select(position);
    const cell = this.cell(position);
    if (!cell) return;
    if (this.view.state.selection.main.head !== this.widget.from) {
      this.view.dispatch({ selection: { anchor: this.widget.from } });
    }
    const input = this.root.ownerDocument.createElement('textarea');
    input.className = 'md-table-cell-input';
    input.rows = 1;
    input.value = decodeTableCell(this.cellSource(position));
    input.setAttribute('aria-label', `${position.row === 0 ? 'Заголовок' : `Строка ${position.row}`}, столбец ${position.column + 1}`);
    input.spellcheck = false;
    this.editing = { ...position, input, firstChange: true };
    cell.replaceChildren(input);
    input.addEventListener('input', () => {
      if (!this.apply(editTableCell(this.widget.source, position.row, position.column, input.value))) {
        input.value = decodeTableCell(this.cellSource(position));
      }
      this.resizeInput(input);
    });
    input.addEventListener('blur', () => { if (this.editing?.input === input) this.finishCell(); });
    input.addEventListener('keydown', event => this.handleInputKey(event, position, input));
    input.focus();
    input.setSelectionRange(input.value.length, input.value.length);
    this.resizeInput(input);
  }

  private handleInputKey(event: KeyboardEvent, position: CellPosition, input: HTMLTextAreaElement) {
    if (event.isComposing) return;
    if (this.handleHistoryKey(event)) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      this.finishCell();
      this.cell(position)?.focus();
    } else if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      event.stopPropagation();
      if (position.row + 1 < this.table.rows.length) this.openCell({ row: position.row + 1, column: position.column });
      else { this.finishCell(); this.cell(position)?.focus(); }
    } else if (event.key === 'Tab') {
      const width = this.table.rows[0].cells.length;
      const index = position.row * width + position.column + (event.shiftKey ? -1 : 1);
      if (index < 0) return;
      event.preventDefault();
      event.stopPropagation();
      if (index === this.table.rows.length * width) {
        this.finishCell();
        if (!this.apply(editTableRow(this.widget.source, position.row, true), true)) return;
      }
      this.openCell({ row: Math.floor(index / width), column: index % width });
    } else if (event.key === 'Enter') {
      // The textarea inserts a newline; the source stores it as an HTML break.
      event.stopPropagation();
      input.style.height = 'auto';
    }
  }

  private handleHistoryKey(event: KeyboardEvent) {
    const key = event.key.toLowerCase();
    if (event.isComposing || !(event.ctrlKey || event.metaKey) || (key !== 'z' && key !== 'y')) return false;
    event.preventDefault();
    event.stopPropagation();
    if (key === 'y' || event.shiftKey) redo(this.view);
    else undo(this.view);
    return true;
  }

  private handleCellKey(event: KeyboardEvent) {
    if (!(event.target instanceof HTMLTableCellElement)) return;
    const position = this.position(event.target);
    if (event.key === 'Enter' || event.key === ' ' || event.key === 'F2') {
      event.preventDefault();
      event.stopPropagation();
      this.openCell(position);
      return;
    }
    const { row, column } = position;
    const next = {
      row: row + (event.key === 'ArrowDown' ? 1 : event.key === 'ArrowUp' ? -1 : 0),
      column: column + (event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0),
    };
    if (next.row === row && next.column === column) return;
    event.preventDefault();
    event.stopPropagation();
    this.cell(next)?.focus();
  }

  private changeStructure(action: TableAction) {
    this.finishCell();
    const { row, column } = this.selected;
    const source = this.widget.source;
    const add = action.startsWith('add');
    const isRow = action.endsWith('row');
    const raw = isRow ? editTableRow(source, row, add) : editTableColumn(source, column, add);
    if (this.apply(raw, true)) {
      this.select({
        row: Math.min(row + (add && isRow ? 1 : 0), this.table.rows.length - 1),
        column: Math.min(column + (add && !isRow ? 1 : 0), this.table.rows[0].cells.length - 1),
      });
      const button = this.buttons.get(action)!;
      if (button.disabled) this.menu.querySelector('summary')?.focus();
      else button.focus();
    }
  }
}

function tables(state: EditorState) {
  const ranges: Range<Decoration>[] = [];
  syntaxTree(state).iterate({
    enter({ name, from, to, node }) {
      if (name !== 'Table') return;
      if (node.parent?.name === 'Document') {
        const raw = state.sliceDoc(from, to);
        const html = renderMarkdownTable(raw);
        if (html !== null) ranges.push(Decoration.replace({ block: true, widget: new TableWidget(from, raw, html) }).range(from, to));
      }
      return false;
    },
  });
  return Decoration.set(ranges);
}

const tableField = StateField.define({
  create: tables,
  update(value, transaction) {
    if (!transaction.docChanged && syntaxTree(transaction.startState) === syntaxTree(transaction.state)) return value;
    return tables(transaction.state);
  },
  provide: field => [
    EditorView.decorations.from(field),
    EditorView.atomicRanges.of(view => view.state.field(field)),
  ],
});

export const markdownLiveTables = tableField;
