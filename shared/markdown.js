const FENCE = /^\s*(```|~~~)/;

// Splits Markdown into the text before the first "## " heading and one block per heading.
export function parseBody(body) {
  const intro = [], blocks = [];
  let fenced = false;
  for (const line of body.replace(/\r\n/g, '\n').split('\n')) {
    if (FENCE.test(line)) fenced = !fenced;
    const h = !fenced && /^##\s+(.+?)\s*$/.exec(line);
    if (h) blocks.push({ heading: h[1], body: [] });
    else (blocks.length ? blocks.at(-1).body : intro).push(line);
  }
  const join = l => l.join('\n').trim();
  return { intro: join(intro), blocks: blocks.map(b => ({ heading: b.heading, body: join(b.body) })) };
}

// An unclosed code fence would swallow the headings that follow it.
function closed(text) {
  const t = text.trim();
  const fences = t.split('\n').filter(l => FENCE.test(l));
  return fences.length % 2 ? `${t}\n${FENCE.exec(fences.at(-1))[1]}` : t;
}

export const serializeBody = ({ intro, blocks }) =>
  [closed(intro), ...blocks.map(b => `## ${b.heading.trim() || 'Untitled'}\n\n${closed(b.body)}`.trim())]
    .filter(Boolean).join('\n\n');

export const getBlock = (blocks, heading) => blocks.find(b => b.heading === heading)?.body ?? '';

// Sets one block, adding it at the end or dropping it when empty.
// Only the first block with that heading is touched, in case a file has the same heading twice.
export function setBlock(blocks, heading, body) {
  const found = blocks.findIndex(b => b.heading === heading);
  if (body === '') return blocks.filter((_, i) => i !== found);
  return found < 0 ? [...blocks, { heading, body }] : blocks.map((b, i) => i === found ? { ...b, body } : b);
}

const untouched = ({ data, intro, blocks }) => !data.own_boxes && !intro && !blocks.length;
// Whether a page still gets text boxes to start with.
export const hasRoom = (page, start) => !page.data.own_boxes && !(start !== undefined && untouched(page));

// The whole page as Markdown. An untouched page shows what its section starts with: headings only, or a whole layout.
// Until a page is edited in the app, the questions it has no answer for are added as headings.
// After that the file has all of its boxes, so a deleted one stays deleted.
export function pageText({ data, intro, blocks }, { questions, start }) {
  if (data.own_boxes) return serializeBody({ intro, blocks });
  if (start !== undefined && untouched({ data, intro, blocks })) return start;
  blocks = [...blocks];
  let at = 0;
  for (const { q } of questions) {
    const found = blocks.findIndex(b => b.heading === q);
    if (found < 0) blocks.splice(at++, 0, { heading: q, body: '' });
    else at = found + 1;
  }
  return serializeBody({ intro, blocks });
}

const ITEM = /^\s*[-*] \[([ xX])\] ?(.*)$/;
export function parseChecklist(text) {
  const items = [], rest = [];
  for (const line of text.split('\n')) {
    const m = ITEM.exec(line);
    if (m) items.push({ done: m[1] !== ' ', text: m[2] });
    else if (line.trim()) rest.push(line);
  }
  return { items, rest };
}
export const serializeChecklist = ({ items, rest }) =>
  [...items.map(i => `- [${i.done ? 'x' : ' '}] ${i.text}`), ...(rest.length ? ['', ...rest] : [])].join('\n');
