// All data lives in Markdown files. Every operation is synchronous, so requests can never interleave.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import YAML from 'yaml';
import { SECTIONS, STARTS, TEMPLATE_NOTE, asList, columnFor, columnsOf, firstColumn, fold, isBuiltIn, setupOf, slugify, templateOf, validId } from '../shared/gdd.js';

export class HttpError extends Error {
  constructor(status, message, extra) { super(message); this.status = status; this.extra = extra; }
}
const hash = s => crypto.createHash('sha1').update(s).digest('hex').slice(0, 16);
const OLD_READMES = ['370976b0182d45fa', 'f6a68d1ba6d3d388'];
const IMAGE = /\.(png|jpe?g|webp|gif|avif)$/i;
export const IMAGE_TYPES = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/gif': 'gif', 'image/avif': 'avif' };

const README = `# Game ideas

This folder is the data of the Gamify app. Everything is plain Markdown, so people and AI tools can read and edit it directly. The app picks up changes when its window gets focus.

- \`inbox.md\`: quick thoughts that are not sorted yet, one list item each.
- \`<game>/game.md\`: title, pitch, status, genre and platform at the top, then the overview.
- \`<game>/features/<name>.md\`: one mechanic per file.
- \`<game>/decisions.md\`: what was decided and why, one \`## date: title\` heading each. Do not suggest changing these.
- \`<game>/art/\`: mood board images.
- \`<game>/template.md\`: only present when this game has its own setup. It lists the sections, their questions and the board columns. Read it first.
- \`templates/\`: setups that can be used for new games.
- Any other \`.md\` file in a game's folder is a section too. The standard ones, only present when used: ${SECTIONS.filter(s => !['overview', 'mechanics', 'decisions'].includes(s.id)).map(s => `\`${s.id}.md\``).join(', ')}.

Feature files start with these fields:

\`\`\`yaml
---
title: Fishing rod
status: planned        # idea, planned, building, done or cut, unless template.md lists other columns
priority: high         # high, medium, low
depends_on: [oxygen-system]   # file names of other features, without .md
---
\`\`\`

A \`## Done when\` heading holds a checklist (\`- [ ] ...\`) that says when the feature is finished. After building a feature, tick its items and set its \`status\` to the finished column, normally \`done\`.
`;

export function createStore(root) {
  fs.mkdirSync(root, { recursive: true });
  const readme = path.join(root, 'README.md');
  // Replaces the README of an earlier version, unless someone changed it.
  if (!fs.existsSync(readme) || OLD_READMES.includes(hash(fs.readFileSync(readme, 'utf8').replace(/\r\n/g, '\n')))) fs.writeFileSync(readme, README);

  const safe = name => {
    if (typeof name !== 'string' || !/^[^.\\/:*?"<>|\x00-\x1f][^\\/:*?"<>|\x00-\x1f]*$/.test(name)) throw new HttpError(400, 'That name is not allowed.');
    return name;
  };
  const gameDir = g => {
    const dir = path.join(root, safe(g));
    if (!fs.existsSync(path.join(dir, 'game.md'))) throw new HttpError(404, 'This game does not exist.');
    return dir;
  };
  const write = (file, text) => {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const tmp = `${file}.tmp`;
    fs.writeFileSync(tmp, text);
    fs.renameSync(tmp, file);
  };
  const readDoc = file => {
    if (!fs.existsSync(file)) return { data: {}, body: '', version: 'new' };
    const raw = fs.readFileSync(file, 'utf8');
    const version = hash(raw);
    const text = raw.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n');
    const m = /^---\n([\s\S]*?)\n?---[ \t]*(?:\n|$)([\s\S]*)$/.exec(text);
    if (!m) return { data: {}, body: text.trim(), version };
    try {
      const data = YAML.parse(m[1]) ?? {};
      if (typeof data !== 'object' || Array.isArray(data)) throw new Error('expected "name: value" lines');
      return { data, body: m[2].trim(), version };
    } catch (e) {
      return { data: {}, body: text, version, error: `The fields at the top of ${path.basename(file)} cannot be read: ${e.message.split('\n')[0]}` };
    }
  };
  const writeDoc = (file, { data = {}, body = '' }) => {
    const front = Object.keys(data).length ? `---\n${YAML.stringify(data)}---\n\n` : '';
    write(file, `${front}${body.trim()}\n`);
    return readDoc(file);
  };
  const saveDoc = (file, { data, body, version }) => {
    if (!data || typeof data !== 'object' || Array.isArray(data) || typeof body !== 'string') throw new HttpError(400, 'Invalid document.');
    const current = readDoc(file);
    if (current.error) throw new HttpError(422, `${current.error}. Fix the file in a text editor first.`);
    if (current.version !== version) throw new HttpError(409, 'This file was changed outside the app.', { current });
    return writeDoc(file, { data, body });
  };
  const trash = target => {
    const bin = path.join(root, '.trash');
    fs.mkdirSync(bin, { recursive: true });
    fs.renameSync(target, path.join(bin, `${new Date().toISOString().replace(/[:.]/g, '-')}-${path.basename(target)}`));
  };
  const unique = (dir, base, ext = '') => {
    let name = base + ext;
    for (let n = 2; fs.existsSync(path.join(dir, name)); n++) name = `${base}-${n}${ext}`;
    return name;
  };
  const list = dir => fs.existsSync(dir) ? fs.readdirSync(dir, { withFileTypes: true }).filter(e => !e.name.startsWith('.')) : [];
  const features = dir => list(path.join(dir, 'features')).filter(e => e.isFile() && e.name.endsWith('.md'))
    .map(e => ({ slug: e.name.slice(0, -3), ...readDoc(path.join(dir, 'features', e.name)) }));
  const images = dir => list(path.join(dir, 'art')).filter(e => e.isFile() && IMAGE.test(e.name)).map(e => e.name);
  // The standard sections, the ones this game added, and every other Markdown file in its folder.
  const docs = dir => {
    const out = { template: readDoc(path.join(dir, 'template.md')) };
    const files = list(dir).filter(e => e.isFile() && e.name.endsWith('.md')).map(e => e.name.slice(0, -3)).filter(validId);
    const added = asList(out.template.data.sections).map(s => s?.id).filter(validId);
    const standard = SECTIONS.map(s => s.id).filter(id => !['overview', 'mechanics'].includes(id));
    for (const id of new Set(['game', ...standard, ...added, ...files])) {
      if (!['overview', 'mechanics'].includes(id)) out[id] = readDoc(path.join(dir, `${id}.md`));
    }
    return out;
  };
  const slugs = () => list(root).filter(e => e.isDirectory() && fs.existsSync(path.join(root, e.name, 'game.md'))).map(e => e.name);
  const need = (v, what) => {
    if (typeof v !== 'string' || !v.trim()) throw new HttpError(400, `${what} is required.`);
    return v.trim();
  };

  const templatesDir = path.join(root, 'templates');
  const templateFile = t => {
    const file = path.join(templatesDir, `${safe(t)}.md`);
    if (!fs.existsSync(file)) throw new HttpError(404, 'This template does not exist any more.');
    return file;
  };
  const readTemplate = t => {
    const doc = readDoc(templateFile(t));
    if (doc.error) throw new HttpError(422, `${doc.error}. Fix the file in a text editor first.`);
    return doc;
  };
  const sameName = (title, except) => api.listTemplates().find(t => t.slug !== except && fold(t.title) === fold(title));

  const inboxFile = path.join(root, 'inbox.md');
  const readInbox = () => {
    const text = fs.existsSync(inboxFile) ? fs.readFileSync(inboxFile, 'utf8').replace(/\r\n/g, '\n') : '# Inbox\n';
    const head = [], items = [];
    for (const line of text.split('\n')) {
      if (line.startsWith('- ')) items.push([line.slice(2)]);
      else if (items.length) items.at(-1).push(line.replace(/^ {2}/, ''));
      else head.push(line);
    }
    return { head: head.join('\n').trim(), items: items.map((l, i) => {
      const raw = l.join('\n').trim();
      const m = /^(\d{4}-\d\d-\d\d \d\d:\d\d) \| ([\s\S]*)$/.exec(raw);
      return { id: hash(`${i}:${raw}`), raw, date: m?.[1] ?? '', text: m ? m[2] : raw };
    }) };
  };
  const writeInbox = ({ head, items }) =>
    write(inboxFile, `${head}\n\n${items.map(i => `- ${i.raw.replace(/\n/g, '\n  ')}`).join('\n')}\n`);

  const api = {
    listGames: () => slugs().map(slug => {
      const dir = path.join(root, slug);
      const { data, error } = readDoc(path.join(dir, 'game.md'));
      const setup = { docs: { template: readDoc(path.join(dir, 'template.md')) } };
      const board = templateOf(setup).find(s => s.id === 'mechanics').title, columns = columnsOf(setup);
      const kinds = features(dir).map(f => columnFor(columns, f.data.status).kind).filter(k => k !== 'cut');
      return { slug, data, error, board, total: kinds.length, done: kinds.filter(k => k === 'done').length,
        updated: Math.max(...['', 'features'].flatMap(d => list(path.join(dir, d)).filter(e => e.isFile()).map(e => fs.statSync(path.join(dir, d, e.name)).mtimeMs))) };
    }).sort((a, b) => b.updated - a.updated),

    createGame({ title, pitch = '', genre = '', start, template }) {
      title = need(title, 'A title');
      if (start && !Object.hasOwn(STARTS, start)) throw new HttpError(400, 'Unknown way to start a game.');
      // Read first, so a missing or broken template never leaves half a game behind.
      const from = template ? { docs: { template: readTemplate(template) } } : null;
      const setup = from ? { sections: templateOf(from), columns: columnsOf(from) } : start ? { sections: STARTS[start].sections() } : null;
      let base = slugify(title, 'game');
      if (base === 'templates') base = 'templates-game';
      const slug = unique(root, base);
      if (setup) writeDoc(path.join(root, slug, 'template.md'), { data: setup, body: TEMPLATE_NOTE });
      writeDoc(path.join(root, slug, 'game.md'), { data: {
        title, pitch: String(pitch).trim(), status: 'idea', genre: String(genre).trim(), platform: '',
        created: new Date().toISOString().slice(0, 10) } });
      return { slug };
    },
    listTemplates: () => list(templatesDir).filter(e => e.isFile() && e.name.endsWith('.md')).map(e => {
      const slug = e.name.slice(0, -3), doc = readDoc(path.join(templatesDir, e.name));
      return { slug, title: String(doc.data.title || slug), error: doc.error, sections: templateOf({ docs: { template: doc } }).filter(s => s.show === true).map(s => s.title) };
    }).sort((a, b) => a.title.localeCompare(b.title)),
    saveTemplate({ game, title, replace }) {
      title = need(title, 'A name');
      const g = api.getGame(game);
      if (g.docs.template.error) throw new HttpError(422, `${g.docs.template.error}. Fix the file in a text editor first.`);
      const old = sameName(title);
      if (old && !replace) throw new HttpError(409, 'There is already a template with this name.');
      if (old) trash(templateFile(old.slug));
      fs.mkdirSync(templatesDir, { recursive: true });
      const slug = old?.slug ?? unique(templatesDir, slugify(title, 'template'), '.md').slice(0, -3);
      writeDoc(path.join(templatesDir, `${slug}.md`), { data: { title, ...setupOf(g) }, body: TEMPLATE_NOTE });
      return { slug };
    },
    renameTemplate(t, title) {
      title = need(title, 'A name');
      const doc = readTemplate(t);
      if (sameName(title, t)) throw new HttpError(409, 'There is already a template with this name.');
      writeDoc(templateFile(t), { data: { ...doc.data, title }, body: doc.body });
    },
    deleteTemplate: t => trash(templateFile(t)),

    getGame(g) {
      const dir = gameDir(g);
      return { slug: g, dir: dir.replace(/\\/g, '/'), features: features(dir), images: images(dir),
        docs: docs(dir) };
    },
    deleteGame: g => trash(gameDir(g)),
    saveGameDoc(g, id, doc) {
      const dir = gameDir(g);
      if (!Object.hasOwn(docs(dir), id)) throw new HttpError(404, 'This section does not exist.');
      return saveDoc(path.join(dir, `${id}.md`), doc);
    },
    deleteSection(g, id) {
      const file = path.join(gameDir(g), `${safe(id)}.md`);
      if (!validId(id) || isBuiltIn(id)) throw new HttpError(400, 'This section can only be hidden.');
      if (fs.existsSync(file)) trash(file);
    },
    createFeature(g, { title, body = '', status }) {
      const dir = path.join(gameDir(g), 'features');
      title = need(title, 'A name');
      // A new card brings back a board that was hidden, so it never lands somewhere invisible.
      const file = path.join(gameDir(g), 'template.md'), template = readDoc(file);
      status ??= firstColumn(columnsOf({ docs: { template } })).id;
      const board = asList(template.data.sections).find(s => s?.id === 'mechanics');
      if (board?.show === false) { board.show = 'auto'; writeDoc(file, template); }
      const slug = unique(dir, slugify(title, 'feature'), '.md').slice(0, -3);
      return { slug, ...writeDoc(path.join(dir, `${slug}.md`), { data: { title, status, priority: 'medium', depends_on: [] }, body: String(body) }) };
    },
    saveFeature(g, f, doc) {
      const file = path.join(gameDir(g), 'features', `${safe(f)}.md`);
      if (!fs.existsSync(file)) throw new HttpError(404, 'This feature was deleted or renamed outside the app.');
      return { slug: f, ...saveDoc(file, doc) };
    },
    deleteFeature(g, f) {
      const dir = path.join(gameDir(g), 'features');
      const file = path.join(dir, `${safe(f)}.md`);
      if (!fs.existsSync(file)) throw new HttpError(404, 'This feature does not exist.');
      trash(file);
      for (const other of features(path.dirname(dir))) {
        const deps = asList(other.data.depends_on);
        if (!other.error && deps.includes(f)) writeDoc(path.join(dir, `${other.slug}.md`), { data: { ...other.data, depends_on: deps.filter(d => d !== f) }, body: other.body });
      }
    },
    addImage(g, name, type, bytes) {
      const ext = IMAGE_TYPES[type];
      if (!ext || !Buffer.isBuffer(bytes) || !bytes.length) throw new HttpError(415, 'Use a PNG, JPG, WebP, GIF or AVIF image.');
      const dir = path.join(gameDir(g), 'art');
      fs.mkdirSync(dir, { recursive: true });
      const file = unique(dir, slugify(String(name).replace(/\.[^.]*$/, ''), 'image'), `.${ext}`);
      fs.writeFileSync(path.join(dir, file), bytes);
      return { file };
    },
    imagePath(g, name) {
      const file = path.join(gameDir(g), 'art', safe(name));
      if (!IMAGE.test(name) || !fs.existsSync(file)) throw new HttpError(404, 'This image does not exist.');
      return file;
    },
    deleteImage: (g, name) => trash(api.imagePath(g, name)),

    inbox: () => readInbox().items.map(({ raw, ...i }) => i).reverse(),
    addInbox(text) {
      text = need(text, 'Some text').replace(/\r\n/g, '\n');
      const box = readInbox(), d = new Date(), p = n => String(n).padStart(2, '0');
      box.items.push({ raw: `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())} | ${text}` });
      writeInbox(box);
    },
    removeInbox(id) {
      const box = readInbox();
      const items = box.items.filter(i => i.id !== id);
      if (items.length === box.items.length) throw new HttpError(409, 'The inbox changed. Try again.');
      writeInbox({ ...box, items });
    },

    search(q) {
      const words = fold(q).split(/\s+/).filter(Boolean);
      if (!words.length) return [];
      const out = [];
      const test = (entry, title, text) => {
        const all = fold(`${title}\n${text}`);
        if (!words.every(w => all.includes(w))) return;
        const line = text.split('\n').find(l => !l.startsWith('#') && words.some(w => fold(l).includes(w))) ?? '';
        out.push({ ...entry, title, snippet: line.trim().slice(0, 160), rank: words.every(w => fold(title).includes(w)) ? 0 : 1 });
      };
      for (const slug of slugs()) {
        const game = api.getGame(slug), d = game.docs.game.data, name = String(d.title || slug);
        test({ game: slug, section: 'overview' }, name, [d.pitch, d.genre, d.platform, game.docs.game.body].filter(Boolean).join('\n'));
        const titles = new Map(templateOf(game).map(s => [s.id, s.title]));
        for (const [id, doc] of Object.entries(game.docs)) {
          if (id === 'game' || id === 'template') continue;
          if (doc.body) test({ game: slug, gameTitle: name, section: id }, titles.get(id) ?? id, doc.body);
        }
        for (const f of game.features) test({ game: slug, gameTitle: name, section: 'mechanics', feature: f.slug }, String(f.data.title || f.slug), f.body);
      }
      for (const i of api.inbox()) test({ inbox: true }, 'Inbox', i.text);
      return out.sort((a, b) => a.rank - b.rank).slice(0, 40);
    },
  };
  return api;
}
