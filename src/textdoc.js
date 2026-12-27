// Converts between Markdown and the text editor's document, so people never see Markdown.
import { Node } from '@tiptap/core';
import StarterKit from '@tiptap/starter-kit';
import { TaskItem, TaskList } from '@tiptap/extension-list';
import { Table, TableCell, TableHeader, TableRow } from '@tiptap/extension-table';
import { MarkdownSerializer } from 'prosemirror-markdown';
import { Lexer } from 'marked';
import { OPTIONS } from '../shared/boxes.js';

export const safeLink = href => /^(https?:|mailto:)/i.test(href) ? href : null;

// A picture in the middle of a sentence. `url` turns its file name into an address the page can load.
const InlinePicture = Node.create({
  name: 'picture', group: 'inline', inline: true, atom: true,
  addOptions: () => ({ url: () => null }),
  addAttributes: () => ({ src: { default: '', rendered: false }, note: { default: '', rendered: false }, title: { default: '', rendered: false } }),
  renderHTML({ node }) {
    const src = this.options.url(node.attrs.src);
    return src ? ['img', { src, alt: node.attrs.note }] : ['span', {}, node.attrs.note || node.attrs.src];
  },
});

const base = url => [
  // Undo works on the whole page, so the editor has none of its own.
  // trailingNode would change a document just by opening it, and Markdown has no underline.
  StarterKit.configure({ undoRedo: false, trailingNode: false, underline: false, document: false, link: { openOnClick: true, defaultProtocol: 'https' } }),
  InlinePicture.configure({ url }),
];
export const textExtensions = (url = () => null) => [Node.create({ name: 'doc', topNode: true, content: 'block+' }), ...base(url), TaskList, TaskItem.configure({ nested: true })];
export const tableExtensions = (url = () => null) => [Node.create({ name: 'doc', topNode: true, content: 'table' }), ...base(url), Table, TableRow, TableHeader.extend({ content: 'paragraph+' }), TableCell.extend({ content: 'paragraph+' })];

// Markdown to document
const same = (a, b) => JSON.stringify(a ?? []) === JSON.stringify(b ?? []);
function inline(tokens = [], marks = []) {
  const out = [];
  const text = (value, m = marks) => {
    const t = value.replace(/\n/g, ' ');
    if (!t) return;
    const last = out.at(-1);
    if (last?.type === 'text' && same(last.marks, m)) last.text += t;
    else out.push({ type: 'text', text: t, ...(m.length ? { marks: m } : {}) });
  };
  const nest = (t, mark) => { for (const n of inline(t.tokens, marks.some(m => m.type === mark.type) ? marks : [...marks, mark])) { if (n.type === 'text') text(n.text, n.marks ?? []); else out.push(n); } };
  for (const t of tokens) {
    if (t.type === 'text' && t.tokens) { for (const n of inline(t.tokens, marks)) { if (n.type === 'text') text(n.text, n.marks ?? []); else out.push(n); } }
    else if (t.type === 'text' || t.type === 'escape') text(t.text);
    else if (t.type === 'strong') nest(t, { type: 'bold' });
    else if (t.type === 'em') nest(t, { type: 'italic' });
    else if (t.type === 'del') nest(t, { type: 'strike' });
    else if (t.type === 'codespan') text(t.text, [{ type: 'code' }]);
    else if (t.type === 'link' && safeLink(t.href)) nest(t, { type: 'link', attrs: { href: t.href } });
    else if (t.type === 'br' || (t.type === 'html' && /^<br\s*\/?>$/i.test(t.raw.trim()))) out.push({ type: 'hardBreak' });
    else if (t.type === 'image') out.push({ type: 'picture', attrs: { src: t.href, note: t.text, title: t.title || '' } });
    else if (t.type !== 'checkbox') text(t.raw);
  }
  return out;
}
const paragraph = content => ({ type: 'paragraph', ...(content.length ? { content } : {}) });
const literal = raw => paragraph(raw.trim().split('\n').flatMap((l, i) => [...(i ? [{ type: 'hardBreak' }] : []), ...(l ? [{ type: 'text', text: l }] : [])]));

const isTask = i => i.task || /^\[[ xX]\]$/.test(i.text.trim());
function list(t) {
  const out = [];
  t.items.forEach((item, n) => {
    const task = isTask(item);
    const empty = task && !item.task;
    const content = empty ? [] : blocks(item.tokens);
    if (content[0]?.type !== 'paragraph') content.unshift(paragraph([]));
    const type = task ? 'taskList' : t.ordered ? 'orderedList' : 'bulletList';
    if (out.at(-1)?.type !== type) out.push({ type, ...(type === 'orderedList' ? { attrs: { start: (Number(t.start) || 1) + n } } : {}), content: [] });
    out.at(-1).content.push(task ? { type: 'taskItem', attrs: { checked: empty ? /x/i.test(item.text) : !!item.checked }, content } : { type: 'listItem', content });
  });
  return out;
}
function blocks(tokens = []) {
  return tokens.flatMap(t => {
    switch (t.type) {
      case 'space': case 'def': case 'checkbox': return [];
      case 'heading': return [{ type: 'heading', attrs: { level: t.depth }, content: inline(t.tokens) }];
      case 'paragraph': return [paragraph(inline(t.tokens))];
      case 'text': return [paragraph(inline(t.tokens ?? [t]))];
      case 'list': return list(t);
      case 'code': return [{ type: 'codeBlock', attrs: { language: t.lang || null }, ...(t.text ? { content: [{ type: 'text', text: t.text }] } : {}) }];
      case 'blockquote': { const content = blocks(t.tokens); return [{ type: 'blockquote', content: content.length ? content : [paragraph([])] }]; }
      case 'hr': return [{ type: 'horizontalRule' }];
      default: return [literal(t.raw)];
    }
  });
}
function lex(md, links) {
  const lexer = new Lexer(OPTIONS);
  Object.assign(lexer.tokens.links, links);
  return lexer.lex(md);
}
export function textToDoc(md, links) {
  const content = blocks(lex(md, links));
  return { type: 'doc', content: content.length ? content : [paragraph([])] };
}
export function tableToDoc(md, links) {
  const t = lex(md, links).find(x => x.type === 'table');
  const row = (cells, type) => ({ type: 'tableRow', content: cells.map(c => ({ type, content: [paragraph(inline(c.tokens))] })) });
  return { type: 'doc', content: [{ type: 'table', content: [row(t.header, 'tableHeader'), ...t.rows.map(r => row(r, 'tableCell'))] }] };
}

// Document to Markdown
const escapeStart = s => s.replace(/^\s+/, '').replace(/^(?:[-+>=|:]|#{1,6}(?=\s|$))/, '\\$&').replace(/^(\d+)([.)])(?=\s|$)/, '$1\\$2');
// Every sign that could mean something in Markdown is written so that it stays an ordinary letter.
const escapeText = (s, start) => { const t = s.replace(/[\\`*~[\]]/g, '\\$&').replace(/(^|[^\p{L}\p{N}])_|_(?=$|[^\p{L}\p{N}])/gu, m => m.replace('_', '\\_')).replace(/<(?=!--)/g, '\\<'); return start ? escapeStart(t) : t; };

const serializer = new MarkdownSerializer({
  text(state, node, parent, i) {
    if (node.marks.some(m => m.type.name === 'code')) return state.text(node.text, false);
    state.write(escapeText(node.text, i === 0 || parent.child(i - 1).type.name === 'hardBreak'));
  },
  paragraph(state, node) { state.renderInline(node); state.closeBlock(node); },
  heading(state, node) { state.write(`${'#'.repeat(Math.max(3, node.attrs.level))} `); state.renderInline(node, false); state.closeBlock(node); },
  bulletList(state, node) { state.renderList(node, '  ', () => '- '); },
  orderedList(state, node) {
    const start = node.attrs.start ?? 1, width = String(start + node.childCount - 1).length + 2;
    state.renderList(node, ' '.repeat(width), i => `${start + i}. `.padEnd(width));
  },
  listItem(state, node) { state.renderContent(node); },
  taskList(state, node) { state.renderList(node, '  ', i => `- [${node.child(i).attrs.checked ? 'x' : ' '}] `); },
  taskItem(state, node) { state.renderContent(node); },
  blockquote(state, node) { state.wrapBlock('> ', null, node, () => state.renderContent(node)); },
  codeBlock(state, node) {
    const fence = '`'.repeat(Math.max(3, ...[...node.textContent.matchAll(/`+/g)].map(m => m[0].length + 1)));
    state.write(`${fence}${node.attrs.language || ''}\n`);
    state.text(node.textContent, false);
    state.ensureNewLine();
    state.write(fence);
    state.closeBlock(node);
  },
  horizontalRule(state, node) { state.write('---'); state.closeBlock(node); },
  hardBreak(state, node, parent, i) { for (let n = i + 1; n < parent.childCount; n++) if (parent.child(n).type !== node.type) return state.write('\n'); },
  picture(state, node) { const { src, note, title } = node.attrs; state.write(`![${note}](${/[\s()]/.test(src) ? `<${src}>` : src}${title ? ` "${title}"` : ''})`); },
}, {
  bold: { open: '**', close: '**', mixable: true, expelEnclosingWhitespace: true },
  italic: { open: '*', close: '*', mixable: true, expelEnclosingWhitespace: true },
  strike: { open: '~~', close: '~~', mixable: true, expelEnclosingWhitespace: true },
  link: { open: '[', close: (s, m) => `](${/[\s()]/.test(m.attrs.href) ? `<${m.attrs.href}>` : m.attrs.href})` },
  code: { open: (s, m, p, i) => ticks(p.child(i), -1), close: (s, m, p, i) => ticks(p.child(i - 1), 1), escape: false },
}, { hardBreakNodeName: 'hardBreak' });
function ticks(node, side) {
  const most = Math.max(0, ...[...(node.text ?? '').matchAll(/`+/g)].map(m => m[0].length));
  const mark = '`'.repeat(most + 1), pad = most ? ' ' : '';
  return side < 0 ? mark + pad : pad + mark;
}

// Headings inside a text are written small, because "## " is a heading box.
export const docToText = doc => serializer.serialize(doc, { tightLists: true }).trim();
export function docToTable(doc) {
  const table = doc.firstChild, rows = [];
  table.forEach(row => {
    const cells = [];
    row.forEach(cell => {
      const lines = [];
      cell.forEach(p => lines.push(serializer.serialize(p.type.schema.topNodeType.create(null, p), { tightLists: true })));
      cells.push(lines.join('\n').trim().replace(/\|/g, '\\|').replace(/\\\\\|/g, '\\|').replace(/\s*\n\s*/g, '<br>'));
      for (let i = 1; i < (cell.attrs.colspan ?? 1); i++) cells.push('');
    });
    rows.push(cells);
  });
  const width = Math.max(...rows.map(r => r.length));
  const line = r => `| ${Array.from({ length: width }, (_, i) => r[i] ?? '').join(' | ')} |`;
  return [line(rows[0]), `|${' --- |'.repeat(width)}`, ...rows.slice(1).map(line)].join('\n');
}
