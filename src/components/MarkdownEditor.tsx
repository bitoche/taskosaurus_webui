import { MouseEvent, useId, useLayoutEffect, useRef, useState } from 'react';
import { Bold, Code, CodeXml, Eye, Italic, Link as LinkIcon, List, ListOrdered, Pencil, Quote } from 'lucide-react';
import { defaultKeymap, history, historyKeymap, isolateHistory } from '@codemirror/commands';
import { markdownKeymap, markdownLanguage } from '@codemirror/lang-markdown';
import { Annotation, Compartment, EditorSelection, EditorState, Transaction } from '@codemirror/state';
import { EditorView, keymap, placeholder as editorPlaceholder } from '@codemirror/view';
import { renderMarkdown } from './renderMarkdown';
import { markdownLivePreview } from './markdownLivePreview';
import './MarkdownEditor.css';

export function RenderedMarkdown({ text, className }: { text: string; className?: string }) {
  const [copyStatus, setCopyStatus] = useState('');
  async function copy(event: MouseEvent<HTMLDivElement>) {
    if (!(event.target instanceof Element)) return;
    const button = event.target.closest('.copy-code-btn');
    const code = button?.closest('.code-block-wrapper')?.querySelector('code')?.textContent;
    if (code === undefined || code === null) return;
    setCopyStatus('');
    try { await navigator.clipboard.writeText(code); setCopyStatus('Код скопирован'); }
    catch { setCopyStatus('Не удалось скопировать код'); }
  }
  return (
    <div className={className}>
      <div onClick={copy} dangerouslySetInnerHTML={{ __html: renderMarkdown(text) }} />
      {copyStatus && <span className="copy-status" role="status">{copyStatus}</span>}
    </div>
  );
}

const tools = [
  { icon: Bold, before: '**', after: '**', title: 'Полужирный' },
  { icon: Italic, before: '*', after: '*', title: 'Курсив' },
  { icon: List, before: '- ', title: 'Список' },
  { icon: ListOrdered, before: '1. ', title: 'Нумерованный список' },
  { icon: Quote, before: '> ', title: 'Цитата' },
  { icon: Code, before: '`', after: '`', title: 'Код' },
  { icon: LinkIcon, before: '[', after: '](url)', title: 'Ссылка' },
];
const externalValue = Annotation.define<boolean>();

export function MarkdownEditor({ value, onChange, placeholder, rows = 3, label, defaultPreview = false, maxLength }: {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  rows?: number;
  label: string;
  defaultPreview?: boolean;
  maxLength?: number;
}) {
  const [preview, setPreview] = useState(defaultPreview);
  const [source, setSource] = useState(false);
  const fieldId = useId();
  const host = useRef<HTMLDivElement>(null);
  const editor = useRef<EditorView | null>(null);
  const presentation = useRef(new Compartment()).current;
  const latest = useRef({ value, onChange });

  useLayoutEffect(() => {
    latest.current = { value, onChange };
    const view = editor.current;
    if (view && view.state.doc.toString() !== value) {
      view.dispatch({
        changes: { from: 0, to: view.state.doc.length, insert: value },
        annotations: [externalValue.of(true), Transaction.addToHistory.of(false)],
      });
    }
  }, [value, onChange]);

  useLayoutEffect(() => {
    if (!host.current) return;
    const view = new EditorView({
      parent: host.current,
      doc: latest.current.value,
      extensions: [
        markdownLanguage,
        history(), keymap.of([...markdownKeymap, ...defaultKeymap, ...historyKeymap]),
        EditorView.lineWrapping,
        EditorView.contentAttributes.of({ 'aria-labelledby': fieldId, 'aria-multiline': 'true' }),
        editorPlaceholder(placeholder ?? ''),
        presentation.of(markdownLivePreview),
        EditorState.transactionFilter.of(transaction => {
          if (maxLength === undefined || !transaction.docChanged || transaction.annotation(externalValue)) return transaction;
          return transaction.newDoc.length <= Math.max(maxLength, transaction.startState.doc.length) ? transaction : [];
        }),
        EditorView.updateListener.of(update => {
          if (update.docChanged && !update.transactions.every(transaction => transaction.annotation(externalValue))) {
            latest.current.onChange(update.state.doc.toString());
          }
        }),
      ],
    });
    editor.current = view;
    return () => { view.destroy(); editor.current = null; };
  }, [fieldId, maxLength, placeholder, presentation]);

  useLayoutEffect(() => {
    editor.current?.dispatch({ effects: presentation.reconfigure(source ? [] : markdownLivePreview) });
  }, [fieldId, maxLength, placeholder, presentation, source]);

  function insert(before: string, after = '') {
    const view = editor.current;
    if (!view) return;
    const change = view.state.changeByRange(range => {
      const selected = view.state.sliceDoc(range.from, range.to);
      const emphasis = before === '*' || before === '**';
      const leading = emphasis ? selected.match(/^[ \t]*/)?.[0] ?? '' : '';
      const trailing = emphasis ? selected.slice(leading.length).match(/[ \t]*$/)?.[0] ?? '' : '';
      const content = selected.slice(leading.length, selected.length - trailing.length);
      const start = range.from + leading.length + before.length;
      const end = start + content.length;
      return {
        changes: { from: range.from, to: range.to, insert: leading + before + content + after + trailing },
        range: range.anchor <= range.head ? EditorSelection.range(start, end) : EditorSelection.range(end, start),
      };
    });
    view.dispatch({ ...change, annotations: isolateHistory.of('full'), scrollIntoView: true });
    view.focus();
  }

  function togglePreview() {
    setPreview(current => !current);
    if (preview) requestAnimationFrame(() => editor.current?.focus());
  }

  const previewLabel = preview ? 'Редактировать' : 'Предпросмотр';

  return (
    <div className="markdown-editor">
      <span className="editor-label" id={fieldId}>{label}</span>
      <div className="markdown-toolbar">
        {!preview && <div className="markdown-buttons" aria-label="Форматирование">
          {tools.map(({ icon: Icon, before, after, title }) => (
            <button key={title} type="button" className="icon-btn" onClick={() => insert(before, after)} title={title} aria-label={title}><Icon /></button>
          ))}
        </div>}
        <div className="markdown-modes" role="group" aria-label="Режим редактора">
          {!preview && <button type="button" className="icon-btn" aria-label="Исходник" title="Исходник"
            aria-pressed={source} onClick={() => setSource(current => !current)}><CodeXml /></button>}
          <button type="button" className="icon-btn" aria-label={previewLabel} title={previewLabel} onClick={togglePreview}>
            {preview ? <Pencil /> : <Eye />}
          </button>
        </div>
      </div>
      <div hidden={preview} className={`markdown-input${source ? ' markdown-input-source' : ''}`}
        style={{ minHeight: `calc(${rows * 1.5}em + 16px)` }} ref={host} />
      {preview && <RenderedMarkdown text={value} className="markdown-preview" />}
    </div>
  );
}
