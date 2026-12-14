import { cursorLineEnd, cursorLineStart, selectLineEnd, selectLineStart } from '@codemirror/commands';
import { syntaxTree } from '@codemirror/language';
import { Prec, type Range } from '@codemirror/state';
import { Decoration, EditorView, keymap, ViewPlugin, ViewUpdate, WidgetType } from '@codemirror/view';
import { markdownLiveTables } from './markdownLiveTables';

const hidden = Decoration.replace({});
const inlineStyles: Record<string, Decoration> = {
  StrongEmphasis: Decoration.mark({ tagName: 'strong' }),
  Emphasis: Decoration.mark({ tagName: 'em' }),
  Strikethrough: Decoration.mark({ tagName: 'del' }),
  InlineCode: Decoration.mark({ class: 'md-live-code' }),
  Link: Decoration.mark({ class: 'md-live-link' }),
};

class Bullet extends WidgetType {
  toDOM(view: EditorView) {
    const bullet = view.dom.ownerDocument.createElement('span');
    bullet.className = 'md-live-bullet';
    bullet.setAttribute('aria-hidden', 'true');
    bullet.textContent = '•';
    return bullet;
  }
}

const bullet = Decoration.replace({ widget: new Bullet() });
const quote = Decoration.line({ class: 'md-live-quote' });
const codeLine = Decoration.line({ class: 'md-live-code-line' });

function decorate(view: EditorView) {
  if (view.composing) return Decoration.none;
  const { state } = view;
  const ranges: Range<Decoration>[] = [];
  function active(from: number, to: number) {
    return view.hasFocus && state.selection.ranges.some(range => range.from <= to && range.to >= from);
  }

  syntaxTree(state).iterate({
    enter({ name, from, to, node }) {
      if (name === 'Table') return false;
      const style = inlineStyles[name];
      if (style) {
        if (active(from, to)) return false;
        const opening = node.firstChild;
        const closing = name === 'Link' ? node.getChildren('LinkMark')[1] : node.lastChild;
        if (!opening || !closing || opening.to >= closing.from) return;
        ranges.push(hidden.range(from, opening.to), style.range(opening.to, closing.from), hidden.range(closing.from, to));
        return;
      }

      const heading = /^(ATX|Setext)Heading([1-6])$/.exec(name);
      if (heading) {
        const line = state.doc.lineAt(from);
        if (!active(line.from, state.doc.lineAt(to).to)) {
          ranges.push(Decoration.line({ class: `md-live-heading md-live-h${heading[2]}` }).range(line.from));
          // A Setext underline sits on its own line. Leave it editable.
          if (heading[1] === 'ATX') {
            for (const mark of node.getChildren('HeaderMark')) {
              const spaces = /^[ \t]*/.exec(state.sliceDoc(mark.to, line.to))?.[0].length ?? 0;
              ranges.push(hidden.range(mark.from, mark.to + spaces));
            }
          }
        }
        return;
      }

      if (name === 'QuoteMark' || name === 'ListMark') {
        const line = state.doc.lineAt(from);
        if (active(line.from, line.to)) return;
        if (name === 'QuoteMark') {
          ranges.push(quote.range(line.from), hidden.range(from, to));
        } else if (node.parent?.parent?.name === 'BulletList') {
          ranges.push(bullet.range(from, to));
        }
      } else if (name === 'FencedCode' || name === 'CodeBlock') {
        const first = state.doc.lineAt(from).number;
        const last = state.doc.lineAt(to).number;
        for (let number = first; number <= last; number++) {
          ranges.push(codeLine.range(state.doc.line(number).from));
        }
      }
    },
  });
  return Decoration.set(ranges, true);
}

const liveDecorations = ViewPlugin.fromClass(class {
  decorations;

  constructor(view: EditorView) {
    this.decorations = decorate(view);
  }

  update(update: ViewUpdate) {
    if (update.docChanged || update.selectionSet || update.focusChanged || update.viewportChanged
      || syntaxTree(update.startState) !== syntaxTree(update.state)) {
      this.decorations = decorate(update.view);
    }
  }
}, { decorations: plugin => plugin.decorations });

export const markdownLivePreview = [
  liveDecorations,
  markdownLiveTables,
  EditorView.inputHandler.of((view, from, to, text) => {
    if (view.composing || from !== to || !/^[ \t]+$/.test(text)) return false;
    const { state } = view;
    let node = syntaxTree(state).resolveInner(from, 1);
    for (let ancestor: typeof node | null = node; ancestor; ancestor = ancestor.parent) {
      if (/^(InlineCode|FencedCode|CodeBlock)$/.test(ancestor.name)) return false;
    }
    while (node.parent && node.from === from) node = node.parent;
    const opening = node.firstChild;
    let start = opening?.to === from && /^(Emphasis|StrongEmphasis|Strikethrough)$/.test(node.name) ? node.from : undefined;
    if (start === undefined) {
      const line = state.doc.lineAt(from);
      const pair = /(?:^|[^*_~\\])(\*{1,2}|_{1,2}|~~)$/.exec(state.sliceDoc(line.from, from))?.[1];
      if (pair && state.sliceDoc(from, from + pair.length) === pair
        && !/[*_~]/.test(state.sliceDoc(from + pair.length, from + pair.length + 1))) start = from - pair.length;
    }
    if (start === undefined) return false;
    view.dispatch({ changes: { from: start, insert: text }, selection: { anchor: from + text.length }, userEvent: 'input.type' });
    return true;
  }),
  // Visual line boundaries can land before a hidden closing marker.
  Prec.high(keymap.of([
    { key: 'Home', run: cursorLineStart, shift: selectLineStart },
    { key: 'End', run: cursorLineEnd, shift: selectLineEnd },
  ])),
];
