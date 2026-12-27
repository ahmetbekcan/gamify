// The default sections of a game design document. Each game can change its own copy in template.md.
// Question text doubles as the heading in the Markdown file.
export const SECTIONS = [
  { id: 'overview', title: 'Overview', always: true, blurb: 'The idea in a nutshell. If someone reads only one page, it is this one.', questions: [
    { q: 'What makes it different?', hint: 'The one thing you would tell a friend about.' },
    { q: 'Who is it for?', hint: 'Think of a person: what else do they play, and how long is one session?' },
    { q: 'Similar games', hint: 'Name two or three, and say what you would borrow or change.' },
    { q: 'How should the player feel?', hint: 'Tense, clever, cozy, powerful...' } ] },
  { id: 'core-loop', title: 'Core loop', show: true, blurb: 'What the player does again and again. If this is fun, the game is fun.', questions: [
    { q: 'What does the player do, step by step?', hint: 'Example: explore, gather, craft, survive the night, explore further.' },
    { q: 'Why is it fun to repeat?', hint: 'What changes each time around?' },
    { q: 'What is the reward?', hint: 'What does the player gain at the end of each loop?' },
    { q: 'How does the player win or lose?', hint: 'It is fine if your game has no ending. Say so.' } ] },
  { id: 'mechanics', title: 'Mechanics', blurb: 'The rules and systems of the game, one card for each. Drag a card when its status changes.', questions: [] },
  { id: 'progression', title: 'Progression & balance', blurb: 'How the player and the challenge grow over time.', questions: [
    { q: 'How does the player get stronger?', hint: 'Levels, gear, new abilities, or only skill.' },
    { q: 'What gets unlocked, and when?', hint: 'A rough order is enough.' },
    { q: 'How does difficulty rise?', hint: 'More enemies, less time, harder puzzles...' },
    { q: 'Economy', hint: 'What does the player earn, and what do they spend it on?' } ] },
  { id: 'story', title: 'Story & world', blurb: 'Who, where and why.', questions: [
    { q: 'Where and when does it happen?', hint: 'Describe the place in a few sentences.' },
    { q: 'Who is the player?', hint: 'What do they want, and what stands in their way?' },
    { q: 'Other characters', hint: 'Name each one and what they are there for.' },
    { q: 'What happens?', hint: 'Beginning, middle, end. One line each to start.' } ] },
  { id: 'levels', title: 'Levels & content', blurb: 'The things that fill the game.', questions: [
    { q: 'Levels or areas', hint: 'List them, with what is special about each.' },
    { q: 'Enemies and obstacles', hint: 'What does each one force the player to do?' },
    { q: 'Items', hint: 'What can be found, used or collected?' } ] },
  { id: 'art-direction', title: 'Art direction', blurb: 'How the game looks. Pictures say it faster than words, so start with the mood board.', questions: [
    { q: 'Three words for the mood', hint: 'Example: lonely, glowing, quiet.' },
    { q: 'Visual style', hint: '2D or 3D? Pixel art, low poly, hand drawn? How detailed?' },
    { q: 'Which games look close to this?', hint: 'And what exactly do you like about their look?' },
    { q: 'Always do', hint: 'Example: rounded shapes, one strong light source.', half: true },
    { q: 'Never do', hint: 'Example: pure black, realistic textures.', half: true } ] },
  { id: 'audio', title: 'Audio', blurb: 'How the game sounds.', questions: [
    { q: 'Music', hint: 'Mood, instruments, and when it changes.' },
    { q: 'Sound effects needed', hint: 'Go through the core loop and list what should make a sound.' },
    { q: 'Voices', hint: 'Full voice, grunts, text only?' } ] },
  { id: 'ui-controls', title: 'UI & controls', blurb: 'What the player sees and presses.', questions: [
    { q: 'Controls', hint: 'List each action and its key, button or touch gesture.' },
    { q: 'What is always on screen?', hint: 'Health, score, map... Fewer is usually better.' },
    { q: 'Menus and screens', hint: 'Title, pause, inventory, settings...' },
    { q: 'How does the player learn to play?', hint: 'Tutorial, hints, or learning by trying.' } ] },
  { id: 'technical', title: 'Technical', blurb: 'How the game is built. AI tools rely on this page, so be specific.', questions: [
    { q: 'Engine and language', hint: 'Include the version. Example: Godot 4, GDScript.' },
    { q: 'Target devices', hint: 'What should it run on, and at what frame rate?' },
    { q: 'Code rules', hint: 'Folder structure, naming, plugins you use or avoid.' },
    { q: 'Known risks', hint: 'What are you unsure how to build?' } ] },
  { id: 'roadmap', title: 'Scope & roadmap', blurb: 'What comes first, and what can wait.', questions: [
    { q: 'What is in the first playable version?', hint: 'The smallest thing that shows whether the core loop is fun.' },
    { q: 'What waits until later?', hint: 'Good ideas that are not needed yet.' },
    { q: 'What is out of scope?', hint: 'Things you have decided not to make.' },
    { q: 'Milestones', hint: 'A few steps, with dates if you like.' } ] },
  { id: 'decisions', title: 'Decisions', show: true, blurb: 'What you decided and why. AI tools get this list too, so they stop suggesting things you already ruled out.', questions: [] },
];
export const GAME_STATUS = ['idea', 'prototyping', 'in production', 'paused', 'released'];
// Board columns. A card's status is the id of its column. `kind` done counts as finished; cut is set aside and not counted.
export const COLUMNS = [
  { id: 'idea', title: 'Idea' }, { id: 'planned', title: 'Planned' }, { id: 'building', title: 'Building' },
  { id: 'done', title: 'Done', kind: 'done' }, { id: 'cut', title: 'Cut', kind: 'cut' },
];
export const PRIORITY = ['high', 'medium', 'low'];
export const DONE_WHEN = 'Done when';

export const asList = v => Array.isArray(v) ? v : v == null || v === '' ? [] : [v];

// Letters without an accent decomposition (such as Turkish dotless i) need their own mapping.
export const fold = s => String(s ?? '').replace(/ı/g, 'i').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
export const slugify = (s, fallback = 'untitled') =>
  fold(s).replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 50).replace(/-+$/, '') || fallback;

const EMPTY = { data: {}, body: '', version: 'new' };
export const docOf = (game, id) => game.docs[id === 'overview' ? 'game' : id] ?? EMPTY;
export const hasContent = (game, id) => {
  if (id === 'mechanics') return game.features.length > 0;
  const d = docOf(game, id);
  return !!d.body.trim() || (id === 'art-direction' && (asList(d.data.palette).length > 0 || game.images.length > 0));
};
// Sections with a special page. The others are plain questions or one free page.
export const isSpecial = id => id === 'mechanics' || id === 'decisions';
export const isBuiltIn = id => SECTIONS.some(s => s.id === id);

// Ids are file names, so anything that could leave the game's folder or hide a core file is refused.
const RESERVED = ['game', 'template'];
export const validId = id => typeof id === 'string' && /^[^.\\/:*?"<>|\x00-\x1f][^\\/:*?"<>|\x00-\x1f]*$/.test(id) && !RESERVED.includes(id.toLowerCase());

const clean = (s, base) => ({
  id: s.id,
  title: String(s.title || base?.title || s.id),
  blurb: String(s.blurb ?? base?.blurb ?? ''),
  show: s.id === 'overview' ? true : s.show === true || s.show === false ? s.show : 'auto',
  mode: s.mode === 'page' ? 'page' : 'questions',
  questions: (s.questions === undefined ? base?.questions ?? [] : asList(s.questions))
    .map(q => typeof q === 'string' ? { q } : q).filter(q => q && typeof q === 'object' && q.q)
    .map(q => ({ q: String(q.q).trim(), hint: String(q.hint ?? ''), ...(q.half ? { half: true } : {}) })),
});

// How one game is organized. `show` is true, false, or 'auto': visible once it has content.
// People and AI tools edit template.md by hand, so nothing in it is taken for granted.
export function templateOf(game) {
  const saved = game.docs.template?.data.sections;
  const legacy = asList(game.docs.game?.data.sections);
  const custom = Array.isArray(saved);
  const seen = new Set();
  const out = (custom ? saved : SECTIONS.map(s => ({ ...s, show: s.show || legacy.includes(s.id) || 'auto' })))
    .filter(s => s && validId(s.id) && !seen.has(s.id.toLowerCase()) && seen.add(s.id.toLowerCase()))
    .map(s => clean(s, SECTIONS.find(d => d.id === s.id)));
  for (const d of SECTIONS) if (!seen.has(d.id)) { seen.add(d.id); out.push(clean({ ...d, show: 'auto' })); }
  if (out[0].id !== 'overview') out.unshift(...out.splice(out.findIndex(s => s.id === 'overview'), 1));
  // Files someone added to the folder become sections of their own.
  for (const id of Object.keys(game.docs)) if (validId(id) && !seen.has(id.toLowerCase())) {
    out.push(clean({ id, title: id[0].toUpperCase() + id.slice(1).replace(/-/g, ' '), show: true, mode: 'page' }));
  }
  return out;
}
export function columnsOf(game) {
  const seen = new Set();
  const list = asList(game.docs.template?.data.columns)
    .map(c => typeof c === 'string' ? { id: slugify(c, 'column'), title: c } : c)
    .filter(c => c && typeof c === 'object' && c.id != null && !seen.has(String(c.id)) && seen.add(String(c.id)))
    .map(c => ({ id: String(c.id), title: String(c.title || c.id), ...(['done', 'cut'].includes(c.kind) ? { kind: c.kind } : {}) }));
  return list.some(c => c.kind !== 'cut') ? list : COLUMNS;
}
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

// Ways to start a game besides the guided setup, which needs no template.
const only = (...ids) => SECTIONS.map(s => ({ ...clean({ ...s, show: ids.includes(s.id) ? true : 'auto' }), ...(s.id === 'overview' ? { mode: 'page' } : {}) }));
export const STARTS = {
  minimal: { title: 'Minimal', blurb: 'One free page and a board', sections: () => only('overview', 'mechanics') },
  blank: { title: 'Blank', blurb: 'One free page, nothing else', sections: () => only('overview') },
};

// The setup of a game without any of its text, ready to be used for other games.
export const setupOf = game => ({ sections: templateOf(game).map(s => ({ ...s, show: isVisible(game, s) || s.show })), columns: columnsOf(game) });

export const isVisible = (game, s) => s.show === true || (s.show === 'auto' && hasContent(game, s.id));

export function newSectionId(game, title) {
  const taken = [...RESERVED, ...templateOf(game).map(s => s.id.toLowerCase()), ...Object.keys(game.docs).map(d => d.toLowerCase())];
  const base = slugify(title, 'section');
  let id = base;
  for (let n = 2; taken.includes(id); n++) id = `${base}-${n}`;
  return id;
}

export const TEMPLATE_NOTE = `This file says how the notes of this game are organized. The Gamify app reads it, and you can edit it by hand.

- \`id\` is the name of the section's file, without .md. The overview is in game.md, and mechanics has one file per card in features/.
- \`show\` is true, false, or auto (visible once it has content).
- \`columns\` are the columns of the board. A card's \`status\` is the \`id\` of its column. Kind done counts as finished, kind cut is set aside.
- \`mode\` is questions (one \`## heading\` per question) or page (free text).
- Removing a question or hiding a section never deletes what was written.`;
