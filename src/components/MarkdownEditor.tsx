import { MouseEvent, useId, useRef, useState } from 'react';
import { Bold, Code, Eye, Italic, Link as LinkIcon, List, ListOrdered, Pencil, Quote } from 'lucide-react';
import { Marked, Renderer } from 'marked';
import './MarkdownEditor.css';

function escapeHtml(text: string) {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

function webUrl(value: string) {
  try {
    const url = new URL(value, document.baseURI);
    if (url.protocol === 'https:' || url.protocol === 'http:') return url.href;
  } catch { /* Некорректный адрес отображается как текст. */ }
  return null;
}

const renderer = new Renderer();
renderer.html = ({ text }) => escapeHtml(text);
renderer.link = function ({ href, title, tokens }) {
  const content = this.parser.parseInline(tokens);
  const url = webUrl(href);
  return url ? `<a href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer"${title ? ` title="${escapeHtml(title)}"` : ''}>${content}</a>` : content;
};
renderer.image = ({ href, title, text }) => {
  const url = webUrl(href);
  return url ? `<img src="${escapeHtml(url)}" alt="${escapeHtml(text)}" loading="lazy" referrerpolicy="no-referrer"${title ? ` title="${escapeHtml(title)}"` : ''}>` : escapeHtml(text);
};
renderer.code = ({ text, lang }) => `<div class="code-block-wrapper">
  <div class="code-block-header"><span>${escapeHtml(lang?.trim() || 'Код')}</span><button type="button" class="copy-code-btn">Скопировать</button></div>
  <pre><code>${escapeHtml(text)}</code></pre></div>`;
const renderTable = renderer.table;
renderer.table = function (token) {
  return `<div class="markdown-table-wrapper">${renderTable.call(this, token)}</div>`;
};
const markdown = new Marked({ renderer, gfm: true, async: false });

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
      <div onClick={copy} dangerouslySetInnerHTML={{ __html: markdown.parse(text, { async: false }) }} />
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
  const fieldId = useId();
  const textarea = useRef<HTMLTextAreaElement>(null);

  function insert(before: string, after = '') {
    const field = textarea.current;
    if (!field) return;
    const { selectionStart: start, selectionEnd: end } = field;
    const next = value.slice(0, start) + before + value.slice(start, end) + after + value.slice(end);
    if (maxLength !== undefined && next.length > maxLength) return;
    onChange(next);
    requestAnimationFrame(() => { field.focus(); field.setSelectionRange(start + before.length, end + before.length); });
  }

  return (
    <div className="markdown-editor">
      {preview ? <span className="editor-label">{label}</span> : <label className="editor-label" htmlFor={fieldId}>{label}</label>}
      <div className="markdown-toolbar">
        {!preview && <div className="markdown-buttons" aria-label="Форматирование">
          {tools.map(({ icon: Icon, before, after, title }) => (
            <button key={title} type="button" className="icon-btn" onClick={() => insert(before, after)} title={title} aria-label={title}><Icon /></button>
          ))}
        </div>}
        <button type="button" className="preview-toggle control-btn" onClick={() => setPreview(current => !current)}>
          {preview ? <><Pencil />Редактировать</> : <><Eye />Предпросмотр</>}
        </button>
      </div>
      {preview ? <RenderedMarkdown text={value} className="markdown-preview" />
        : <textarea ref={textarea} id={fieldId} value={value} onChange={event => onChange(event.target.value)}
          placeholder={placeholder} rows={rows} maxLength={maxLength} className="markdown-textarea" />}
    </div>
  );
}
