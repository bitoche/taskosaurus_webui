import { Marked, Renderer } from 'marked';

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
renderer.html = ({ text }) => /^<br[ \t]*\/?>$/i.test(text.trim()) ? '<br>' : escapeHtml(text);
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
  return `<div class="markdown-table-wrapper" style="--md-table-columns: ${token.header.length}">${renderTable.call(this, token)}</div>`;
};
const markdown = new Marked({ renderer, gfm: true, async: false });

export function renderMarkdown(text: string) {
  return markdown.parse(text, { async: false });
}

export function renderMarkdownTable(text: string) {
  const tokens = markdown.lexer(text);
  return tokens.length === 1 && tokens[0].type === 'table' ? markdown.parser(tokens) : null;
}
