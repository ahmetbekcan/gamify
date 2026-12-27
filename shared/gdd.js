import { outline, writeLabeled } from './boxes.js';
import { hasRoom, pageText, parseBody } from './markdown.js';

// Columns a board starts with. A card's status is the id of its column. `kind` done counts as finished; cut is not counted.
export const BOARD_COLUMNS = [{ id: 'todo', title: 'To do' }, { id: 'doing', title: 'Doing' }, { id: 'done', title: 'Done', kind: 'done' }];

const field = (label, options) => writeLabeled({ label, value: '', options });
const beside = (a, b) => `<!-- row -->\n\n${a}\n\n<!-- next -->\n\n${b}\n\n<!-- /row -->`;
// A page that starts with more than headings and texts.
const layout = (top, ...questions) => ({ questions: questions.map(q => ({ q })), start: [...top, ...questions.map(q => `## ${q}\n\n<!-- text -->`)].join('\n\n') });

// The default sections of a game design document. They only say what a page starts with: everything here can also be made in the app,
// and no section has rules of its own. Each game can change its own copy in template.yaml.
// Questions are the headings a new page starts with, and `start` is a whole layout.
export const SECTIONS = [
  { id: 'overview', title: 'Overview', blurb: 'The idea in a nutshell. If someone reads only one page, it is this one.', ...layout([
    beside(field('Name'), field('Status', ['Idea', 'Prototyping', 'In production', 'Paused', 'Released'])),
    field('The idea in one sentence'),
    beside(field('Genre'), field('Platform')),
  ], 'What makes it different?', 'Who is it for?', 'Similar games', 'How should the player feel?') },
  { id: 'core-loop', title: 'Core loop', blurb: 'What the player does again and again. If this is fun, the game is fun.', questions: [
    { q: 'What does the player do, step by step?' },
    { q: 'Why is it fun to repeat?' },
    { q: 'What is the reward?' },
    { q: 'How does the player win or lose?' } ] },
  { id: 'mechanics', title: 'Mechanics', blurb: 'The rules and systems of the game, one card for each. Drag a card when its status changes.', questions: [], start: '', board: true, columns: [
    { id: 'idea', title: 'Idea' }, { id: 'planned', title: 'Planned' }, { id: 'building', title: 'Building' }, { id: 'done', title: 'Done', kind: 'done' } ] },
  { id: 'progression', title: 'Progression & balance', blurb: 'How the player and the challenge grow over time.', questions: [
    { q: 'How does the player get stronger?' },
    { q: 'What gets unlocked, and when?' },
    { q: 'How does difficulty rise?' },
    { q: 'Economy' } ] },
  { id: 'story', title: 'Story & world', blurb: 'Who, where and why.', questions: [
    { q: 'Where and when does it happen?' },
    { q: 'Who is the player?' },
    { q: 'Other characters' },
    { q: 'What happens?' } ] },
  { id: 'levels', title: 'Levels & content', blurb: 'The things that fill the game.', questions: [
    { q: 'Levels or areas' },
    { q: 'Enemies and obstacles' },
    { q: 'Items' } ] },
  { id: 'art-direction', title: 'Art direction', blurb: 'How the game looks. Pictures say it faster than words, so start with the mood board.', ...layout([
    '## Mood board\n\n<!-- pictures -->',
    '## Color palette\n\n<!-- palette -->',
  ], 'Three words for the mood', 'Visual style', 'Which games look close to this?', 'Always do', 'Never do') },
  { id: 'audio', title: 'Audio', blurb: 'How the game sounds.', questions: [
    { q: 'Music' },
    { q: 'Sound effects needed' },
    { q: 'Voices' } ] },
  { id: 'ui-controls', title: 'UI & controls', blurb: 'What the player sees and presses.', questions: [
    { q: 'Controls' },
    { q: 'What is always on screen?' },
    { q: 'Menus and screens' },
    { q: 'How does the player learn to play?' } ] },
  { id: 'technical', title: 'Technical', blurb: 'How the game is built. AI tools rely on this page, so be specific.', questions: [
    { q: 'Engine and language' },
    { q: 'Target devices' },
    { q: 'Code rules' },
    { q: 'Known risks' } ] },
  { id: 'roadmap', title: 'Scope & roadmap', blurb: 'What comes first, and what can wait.', questions: [
    { q: 'What is in the first playable version?' },
    { q: 'What waits until later?' },
    { q: 'What is out of scope?' },
    { q: 'Milestones' } ] },
  { id: 'decisions', title: 'Decisions', blurb: 'What you decided and why. AI tools get this list too, so they stop suggesting things you already ruled out.', ...layout([
    '| Decision | Why | Date |\n| --- | --- | --- |\n|  |  |  |\n|  |  |  |',
  ]) },
];
export const GAME_STATUS = ['idea', 'prototyping', 'in production', 'paused', 'released'];
// Each game can have its own choices.
export const statusesOf = game => { const own = asList(game.docs.template?.data.statuses).filter(s => ['string', 'number'].includes(typeof s)).map(String).filter(s => s.trim()); return own.length ? [...new Set(own)] : GAME_STATUS; };
export const PRIORITY = ['high', 'medium', 'low'];
export const DONE_WHEN = 'Done when';

export const asList = v => Array.isArray(v) ? v : v == null || v === '' ? [] : [v];

// Letters without an accent decomposition (such as Turkish dotless i) need their own mapping.
export const fold = s => String(s ?? '').replace(/ı/g, 'i').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
export const slugify = (s, fallback = 'untitled') =>
  fold(s).replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 50).replace(/-+$/, '') || fallback;

const EMPTY = { data: {}, body: '', version: 'new' };
export const docOf = (game, id) => game.docs[id] ?? EMPTY;
// The cards of a section's board are in boards/<section id>/.
export const cardsOf = (game, board) => game.boards?.[board] ?? [];
export const hasContent = (game, id) => {
  if (cardsOf(game, id).length) return true;
  // Headings, names without a value and the top of a table are only the outline of a page.
  const text = docOf(game, id).body.replace(/<!--[\s\S]*?-->/g, '').replace(/^\|.*\n\|[\s:|-]+\|[ \t]*$/gm, '').replace(/^(#{1,6}([ \t].*)?|\*\*.*:\*\*[ \t]*|[| \t]+)$/gm, '');
  return !!text.trim();
};
export const isBuiltIn = id => SECTIONS.some(s => s.id === id);

// Ids are file names, so anything that could leave the game's folder or hide a core file is refused.
const RESERVED = ['game', 'template'];
export const validId = id => typeof id === 'string' && /^[^.\\/:*?"<>|\x00-\x1f][^\\/:*?"<>|\x00-\x1f]*$/.test(id) && !RESERVED.includes(id.toLowerCase());

const clean = (s, base) => {
  const board = (s.board ?? base?.board) === true;
  // Questions of its own replace the standard layout.
  const start = s.start ?? (s.questions === undefined ? base?.start : undefined);
  return {
    id: s.id,
    title: String(s.title || base?.title || s.id),
    blurb: String(s.blurb ?? base?.blurb ?? ''),
    ...(typeof start === 'string' ? { start: start.trim() } : {}),
    ...(board ? { board } : base?.board ? { board: false } : {}),
    ...(board ? { columns: readColumns(s.columns, base?.columns ?? BOARD_COLUMNS) } : {}),
    questions: (s.questions === undefined ? base?.questions ?? [] : asList(s.questions))
      .map(q => typeof q === 'string' ? { q } : q).filter(q => q && typeof q === 'object' && q.q)
      .map(q => ({ q: String(q.q).trim() })),
  };
};

// How one game is organized: its sections, in order.
// People and AI tools edit template.yaml by hand, so nothing in it is taken for granted.
export function templateOf(game) {
  const saved = game.docs.template?.data.sections;
  const seen = new Set();
  const out = (Array.isArray(saved) ? saved : SECTIONS)
    .filter(s => s && validId(s.id) && !seen.has(s.id.toLowerCase()) && seen.add(s.id.toLowerCase()))
    .map(s => clean(s, SECTIONS.find(d => d.id === s.id)));
  // A standard section this game does not list still appears if something was written for it.
  for (const d of SECTIONS) if (!seen.has(d.id)) {
    seen.add(d.id);
    if (cardsOf(game, d.id).length || docOf(game, d.id).version !== 'new') out.push(clean(d));
  }
  // Files someone added to the folder become sections of their own.
  for (const id of Object.keys(game.docs)) if (validId(id) && !seen.has(id.toLowerCase())) {
    out.push(clean({ id, title: id[0].toUpperCase() + id.slice(1).replace(/-/g, ' ') }));
  }
  for (const id of Object.keys(game.boards ?? {})) if (validId(id) && !seen.has(id.toLowerCase())) {
    out.push(clean({ id, title: id[0].toUpperCase() + id.slice(1).replace(/-/g, ' '), board: true }));
  }
  return out;
}
export const hasBoard = s => !!s.board;

function readColumns(value, fallback) {
  const seen = new Set();
  const list = asList(value)
    .map(c => typeof c === 'string' ? { id: slugify(c, 'column'), title: c } : c)
    .filter(c => c && typeof c === 'object' && c.id != null && !seen.has(String(c.id)) && seen.add(String(c.id)))
    .map(c => ({ id: String(c.id), title: String(c.title || c.id), ...(['done', 'cut'].includes(c.kind) ? { kind: c.kind } : {}) }));
  return list.some(c => c.kind !== 'cut') ? list : fallback;
}
export const columnsOf = (game, board) => templateOf(game).find(s => s.id === board)?.columns ?? BOARD_COLUMNS;
// AI tools sometimes write the visible name instead of the id, so both are understood.
export const findColumn = (columns, status) => columns.find(c => c.id === status) ?? columns.find(c => [c.id, c.title].some(n => fold(n) === fold(status)));
export const firstColumn = columns => columns.find(c => !c.kind) ?? columns.find(c => c.kind !== 'cut');
export const columnFor = (columns, status) => findColumn(columns, status) ?? firstColumn(columns);

export function newColumnId(columns, title) {
  const base = slugify(title, 'column');
  let id = base;
  for (let n = 2; columns.some(c => c.id === id); n++) id = `${base}-${n}`;
  return id;
}

// Ways to start a game besides the guided setup, which has every standard section and needs no template.
const only = (...ids) => SECTIONS.filter(s => ids.includes(s.id)).map(s => clean(s.id === 'overview' ? { ...s, questions: [], start: undefined } : s));
export const STARTS = {
  minimal: { title: 'Minimal', blurb: 'One free page and a board', sections: () => only('overview', 'mechanics') },
  blank: { title: 'Blank', blurb: 'One free page, nothing else', sections: () => only('overview') },
};

// The setup of a game without any of its text, ready to be used for other games. Pages start with the boxes they have now, emptied.
const layoutOf = (game, s) => {
  const { start, ...rest } = s;
  const doc = docOf(game, s.id), draft = { ...doc, ...parseBody(doc.body) };
  // An untouched page starts the same way in the next game.
  if (!doc.body && !doc.data.own_boxes) return s;
  const page = outline(pageText(draft, s), { room: hasRoom(draft, start) });
  return { ...rest, questions: parseBody(page).blocks.map(b => ({ q: b.heading })), start: page };
};
export const setupOf = game => ({ sections: templateOf(game).map(s => layoutOf(game, s)), ...(game.docs.template?.data.statuses ? { statuses: statusesOf(game) } : {}) });

// A standard section that this game no longer has, found by its name.
export const missingStandard = (sections, title) => SECTIONS.find(s => fold(s.title) === fold(title).trim() && !sections.some(x => x.id === s.id));

export function newSectionId(game, title) {
  const taken = [...RESERVED, ...templateOf(game).map(s => s.id.toLowerCase()), ...[...Object.keys(game.docs), ...Object.keys(game.boards ?? {})].map(d => d.toLowerCase())];
  const base = slugify(title, 'section');
  let id = base;
  for (let n = 2; taken.includes(id); n++) id = `${base}-${n}`;
  return id;
}

export const TEMPLATE_NOTE = `This file says how the notes of this game are organized. The Gamify app reads and writes it, and you can edit it by hand.
- id is the name of the section's file, without .md.
- questions are the ## headings a page starts with. Once a page was edited in the app, its file has own_boxes: true at the top and only what is in the file counts.
- start is the whole layout a new page starts with, written like a page.
- board: true gives a section a board. Its cards are in boards/<id>/, one file per card.
- columns are the columns of that board. A card's status is the id of its column. Kind done counts as finished, kind cut is not counted.
- statuses are the choices for the status of the game in game.yaml.
- Take a section out of this list only together with its file.`;
