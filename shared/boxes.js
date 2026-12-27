// The content under a heading is a list of rows, and each row holds one to three boxes side by side.
// In the file it stays plain Markdown. Invisible comments mark what Markdown has no words for:
// boxes side by side, empty boxes, fields, dropdowns and containers.
// A box keeps its original Markdown until someone edits it.
// A heading is a box too, but always has a row of its own.
import { Lexer } from 'marked';

export const OPTIONS = { gfm: true, breaks: true };
export const MAX_BESIDE = 3;
const MARK = /^\s*<!--\s*(row|next|\/row|box|\/container|text|pictures|palette)\s*-->\s*$/;
const LABELED = /^\s*<!--\s*(?:field|choices:([\s\S]*?))\s*-->\s*$/;
const CONTAINER = /^\s*<!--\s*container\s*-->\s*$/;
const NAMED = /^\s*\*\*(.*?):\*\*([\s\S]*)$/;
const BLANK = { text: '<!-- text -->', pictures: '<!-- pictures -->', palette: '<!-- palette -->' };
// Only these melt into a neighbor of the same kind. Every other box always starts with its own sign.
const MELTS = ['text', 'pictures', 'palette'];
const COLOR = /^`(#[0-9a-f]{3,8})`[ \t]*(.*)$/i;

// Smaller headings stay part of a text. Inside a container, headings are one level smaller, so they never start a new part of the page.
const isHeading = (t, level) => t.type === 'heading' && t.depth <= level;
export const headingText = md => md.replace(/^\s*#{1,6}[ \t]*/, '');
export const writeHeading = (text, level = 2) => `${'#'.repeat(level)} ${text.replace(/\s*\n\s*/g, ' ')}`;

const isPictures = t => t.type === 'paragraph' && t.tokens.some(x => x.type === 'image') && t.tokens.every(x => x.type === 'image' || x.type === 'br' || (x.type === 'text' && !x.text.trim()));
const isPalette = t => t.type === 'list' && t.items.length > 0 && t.items.every(i => !i.task && COLOR.test(i.text.trim()) && !i.text.trim().includes('\n'));

export function parseBoxes(md, level = 2) {
  const tokens = new Lexer(OPTIONS).lex(md);
  const rows = [];
  let beside = null, last = null;
  const push = box => {
    last = box;
    if (beside?.open && beside.length < MAX_BESIDE) { beside.push(box); beside.open = false; }
    else { rows.push([box]); beside = null; }
  };
  const add = (type, raw) => {
    if (last?.type === type && MELTS.includes(type)) { last.md += raw; return; }
    if (type === 'text' && !raw.trim()) return;
    const before = beside?.at(-1), full = beside && !(beside.open && beside.length < MAX_BESIDE);
    if (full && before?.type === type && MELTS.includes(type)) { last = before; last.md += `\n\n${raw}`; }
    else push({ type, md: raw });
  };
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i], mark = t.type === 'html' && MARK.exec(t.raw)?.[1];
    if (mark === 'row') { beside = []; beside.open = true; rows.push(beside); last = null; }
    else if (mark === 'next') { if (beside) beside.open = true; last = null; }
    else if (mark === '/row') { beside = null; last = null; }
    else if (mark === 'box' || mark?.[0] === '/') last = null;
    else if (mark) { push({ type: mark, md: '' }); last = null; }
    else if (t.type === 'html' && LABELED.test(t.raw)) {
      const options = LABELED.exec(t.raw)[1] !== undefined;
      while (tokens[i + 1]?.type === 'space') i++;
      const next = tokens[i + 1], named = next?.type === 'paragraph' && NAMED.test(next.raw);
      if (named) i++;
      // A lone sign is a dropdown somebody emptied, or nothing at all.
      if (named || options) push({ type: options ? 'select' : 'field', md: `${t.raw.trim()}\n${named ? next.raw : '**:**'}` });
      last = null;
    } else if (t.type === 'html' && CONTAINER.test(t.raw)) {
      // Containers can hold containers, so the end that belongs to this one is counted out.
      let end = i, deep = 0;
      do {
        const x = tokens[end];
        if (x.type === 'html') deep += CONTAINER.test(x.raw) ? 1 : MARK.exec(x.raw)?.[1] === '/container' ? -1 : 0;
      } while (deep && ++end < tokens.length);
      last = null;
      // Without an end, what is inside simply stays part of the page.
      if (!deep) { push({ type: 'container', md: tokens.slice(i, end + 1).map(x => x.raw).join('') }); last = null; i = end; }
    }
    else if (isHeading(t, level)) { beside = null; last = null; rows.push([{ type: 'heading', md: /^\s*#/.test(t.raw) ? t.raw : writeHeading(t.text, level) }]); }
    else if (t.type === 'space') { if (last) last.md += t.raw; }
    else add(t.type === 'table' ? 'table' : isPictures(t) ? 'pictures' : isPalette(t) ? 'palette' : 'text', t.raw);
  }
  // Link addresses can be listed anywhere in a text, so every box gets to know them.
  const links = tokens.links;
  return rows.map(r => [...r].map(b => ({ type: b.type, md: b.md.trim(), links }))).filter(r => r.length);
}

// Neighbors that would melt into one box when read again get a marker between them.
const melts = (a, b) => (a.type === b.type && MELTS.includes(a.type)) || (a.type === 'palette' && b.type === 'text') || (a.type === 'text' && b.type === 'palette');

const isHead = row => row?.[0].type === 'heading';
export const isBlankText = row => row?.length === 1 && row[0].type === 'text' && !row[0].md.trim();
// A page nobody edited yet gets an empty text box to write in, and so does each of its headings.
// Once it was edited, it has exactly the boxes in its file.
export const withRoom = (rows, blank) => rows.length ? rows.flatMap((r, i) => isHead(r) && (!rows[i + 1] || isHead(rows[i + 1])) ? [r, [blank()]] : [r]) : [[blank()]];

export function serializeBoxes(rows) {
  const out = [];
  let before = null;
  rows.forEach(row => {
    const md = row.map(b => b.md.trim() || BLANK[b.type]);
    if (row.length > 1) { out.push('<!-- row -->', md.join('\n\n<!-- next -->\n\n'), '<!-- /row -->'); before = null; return; }
    if (before && row[0].md.trim() && melts(before, row[0])) out.push('<!-- box -->');
    out.push(md[0]);
    before = row[0].md.trim() ? row[0] : null;
  });
  return out.join('\n\n');
}

export const unescape = s => s.replace(/\\([!-/:-@[-`{-~])/g, '$1');
const escape = s => s.replace(/[\\`*_~[\]<]/g, '\\$&').replace(/\s*\n\s*/g, ' ');

export function parsePictures(md) {
  return new Lexer(OPTIONS).lex(md).flatMap(t => t.tokens ?? []).filter(t => t.type === 'image').map(t => ({ src: t.href, note: unescape(t.text), title: t.title || '' }));
}
export const serializePictures = list => list.map(p => `![${escape(p.note)}](${/[\s()]/.test(p.src) ? `<${p.src}>` : p.src}${p.title ? ` "${p.title.replace(/"/g, '\\"')}"` : ''})`).join('\n');

export function parsePalette(md) {
  return new Lexer(OPTIONS).lex(md).flatMap(t => t.items ?? []).map(i => COLOR.exec(i.text.trim())).filter(Boolean).map(m => ({ hex: m[1], name: unescape(m[2]) }));
}
export const serializePalette = list => list.map(c => `- \`${c.hex}\` ${escape(c.name)}`.trimEnd()).join('\n');

// Signs that would end a comment or a choice are written as codes.
const encode = s => s.replace(/\s+/g, ' ').trim().replace(/[&|<>]|-(?=-)/g, c => `&#${c.charCodeAt(0)};`);
const decode = s => s.replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(n)).trim();

// A name with a value: a field, or a dropdown when it has `options`.
export function parseLabeled(md) {
  const at = md.indexOf('-->') + 3, options = LABELED.exec(md.slice(0, at))?.[1], m = NAMED.exec(md.slice(at)) ?? ['', '', ''];
  const plain = s => unescape(s.replace(/\s*\n\s*/g, ' ').trim());
  return { label: plain(m[1]), value: plain(m[2]), ...(options === undefined ? {} : { options: options.split('|').map(decode).filter(Boolean) }) };
}
export const writeLabeled = ({ label, value, options }) =>
  `<!-- ${options ? `choices: ${options.map(encode).join(' | ')}` : 'field'} -->\n**${escape(label.trim())}:** ${escape(value.trim())}`.trimEnd();

// A container: the Markdown of the boxes inside it.
export const parseContainer = md => md.slice(md.indexOf('-->') + 3, md.lastIndexOf('<!--')).trim();
export const writeContainer = body => ['<!-- container -->', body, '<!-- /container -->'].filter(Boolean).join('\n\n');

// The same boxes without what was written in them. Headings, names, choices and column titles stay.
export function outline(md, { level = 2, room } = {}) {
  const empty = b => {
    if (b.type === 'heading') return b.md;
    if (b.type === 'field' || b.type === 'select') return writeLabeled({ ...parseLabeled(b.md), value: '' });
    if (b.type === 'container') return writeContainer(outline(parseContainer(b.md), { level: 3 }));
    if (b.type === 'table') { const lines = b.md.split('\n'), n = new Lexer(OPTIONS).lex(b.md)[0].header.length; return [...lines.slice(0, 2), ...lines.slice(2).map(() => `|${'  |'.repeat(n)}`)].join('\n'); }
    return '';
  };
  const rows = parseBoxes(md, level).map(r => r.map(b => ({ ...b, md: empty(b) })));
  return serializeBoxes(room ? withRoom(rows, () => ({ type: 'text', md: '' })) : rows);
}

export const EMPTY_TABLE = '|  |  |  |\n| --- | --- | --- |\n|  |  |  |\n|  |  |  |';

// Moving boxes around. Rows are never changed in place.
const find = (rows, id) => { const r = rows.findIndex(row => row.some(b => b.id === id)); return [r, r < 0 ? -1 : rows[r].findIndex(b => b.id === id)]; };
const splice = (list, at, remove, ...add) => [...list.slice(0, at), ...add, ...list.slice(at + remove)];

export const removeBox = (rows, id) => rows.map(r => r.filter(b => b.id !== id)).filter(r => r.length);
export function insertBox(rows, box, targetId, side = 'below') {
  const [r, c] = find(rows, targetId);
  if (r < 0) return [...rows, [box]];
  if (side === 'above' || side === 'below') return splice(rows, r + (side === 'below' ? 1 : 0), 0, [box]);
  if (rows[r].length >= MAX_BESIDE) return rows;
  return splice(rows, r, 1, splice(rows[r], c + (side === 'right' ? 1 : 0), 0, box));
}
export function moveBox(rows, id, targetId, side) {
  if (id === targetId) return rows;
  const [r, c] = find(rows, id), [t] = find(rows, targetId);
  if (r < 0 || t < 0) return rows;
  if ((side === 'left' || side === 'right') && (rows[r][c].type === 'heading' || rows[t][0].type === 'heading' || (r !== t && rows[t].length >= MAX_BESIDE))) return rows;
  return insertBox(removeBox(rows, id), rows[r][c], targetId, side);
}
// One step up or down: out of a shared row first, then past the next row.
export function stepBox(rows, id, by) {
  const [r, c] = find(rows, id);
  if (r < 0) return rows;
  if (rows[r].length > 1) return splice(removeBox(rows, id), r + (by > 0 ? 1 : 0), 0, [rows[r][c]]);
  if (!rows[r + by]) return rows;
  return rows.map((row, i) => i === r ? rows[r + by] : i === r + by ? rows[r] : row);
}
