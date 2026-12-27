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

// Sets one block, dropping it when empty. `order` keeps new blocks in the order of the questions.
// Only the first block with that heading is touched, in case a file has the same heading twice.
export function setBlock(blocks, heading, body, order = []) {
  const found = blocks.findIndex(b => b.heading === heading);
  if (body === '') return blocks.filter((_, i) => i !== found);
  if (found >= 0) return blocks.map((b, i) => i === found ? { ...b, body } : b);
  const at = order.indexOf(heading);
  const next = at < 0 ? -1 : blocks.findIndex(b => !order.includes(b.heading) || order.indexOf(b.heading) > at);
  const i = next < 0 ? blocks.length : next;
  return [...blocks.slice(0, i), { heading, body }, ...blocks.slice(i)];
}

// Moves answers along when questions are renamed. Two answers that end up under one heading are joined.
export function renameBlocks(blocks, names) {
  const out = [];
  for (const b of blocks) {
    const heading = names.get(b.heading) ?? b.heading;
    const same = out.find(o => o.heading === heading && (o.renamed || heading !== b.heading));
    if (same) same.body = [same.body, b.body].filter(x => x.trim()).join('\n\n');
    else out.push({ heading, body: b.body, renamed: heading !== b.heading });
  }
  return out.map(({ heading, body }) => ({ heading, body }));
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
