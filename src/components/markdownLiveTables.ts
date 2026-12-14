import { syntaxTree } from '@codemirror/language';
import { EditorState, StateEffect, StateField, type Range } from '@codemirror/state';
import { Decoration, EditorView, WidgetType } from '@codemirror/view';
import { renderMarkdownTable } from './renderMarkdown';

class TableWidget extends WidgetType {
  constructor(readonly from: number, readonly html: string) { super(); }

  eq(other: TableWidget) {
    return this.from === other.from && this.html === other.html;
  }

  toDOM(view: EditorView) {
    const doc = view.dom.ownerDocument;
    const widget = doc.createElement('div');
    widget.className = 'md-live-table';
    widget.tabIndex = 0;
    widget.setAttribute('role', 'group');
    widget.setAttribute('aria-label', 'Таблица Markdown. Enter для редактирования');
    widget.innerHTML = this.html;
    const edit = () => {
      view.focus();
      view.dispatch({
        selection: { anchor: this.from + 1 },
        effects: tableFocus.of(true),
        scrollIntoView: true,
      });
    };
    widget.addEventListener('click', event => {
      if (event.target instanceof Element && event.target.closest('a')) return;
      edit();
    });
    widget.addEventListener('keydown', event => {
      if (event.target !== widget || (event.key !== 'Enter' && event.key !== ' ')) return;
      event.preventDefault();
      edit();
    });
    return widget;
  }
}

function tables(state: EditorState, focused: boolean) {
  const ranges: Range<Decoration>[] = [];
  syntaxTree(state).iterate({
    enter({ name, from, to }) {
      if (name !== 'Table') return;
      const active = focused && state.selection.ranges.some(range => range.from < to && range.to > from);
      if (!active) {
        const html = renderMarkdownTable(state.sliceDoc(from, to));
        if (html !== null) ranges.push(Decoration.replace({ block: true, widget: new TableWidget(from, html) }).range(from, to));
      }
      return false;
    },
  });
  return Decoration.set(ranges);
}

const tableFocus = StateEffect.define<boolean>();
const tableField = StateField.define({
  create: state => ({ focused: false, decorations: tables(state, false) }),
  update(value, transaction) {
    const focus = transaction.effects.find(effect => effect.is(tableFocus));
    if (!focus && !transaction.docChanged && !transaction.selection
      && syntaxTree(transaction.startState) === syntaxTree(transaction.state)) return value;
    const focused = focus?.value ?? value.focused;
    return { focused, decorations: tables(transaction.state, focused) };
  },
  provide: field => EditorView.decorations.from(field, value => value.decorations),
});

export const markdownLiveTables = [
  tableField,
  EditorView.focusChangeEffect.of((_, focused) => tableFocus.of(focused)),
];
