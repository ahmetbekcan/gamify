// All data lives in Markdown files. Every operation is synchronous, so requests can never interleave.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import YAML from 'yaml';
import { parseBody, serializeBody } from '../shared/markdown.js';
import { SECTIONS, STARTS, TEMPLATE_NOTE, asList, cardsOf, columnFor, columnsOf, firstColumn, fold, hasBoard, setupOf, slugify, statusesOf, templateOf, validId } from '../shared/gdd.js';

export class HttpError extends Error {
  constructor(status, message, extra) { super(message); this.status = status; this.extra = extra; }
}
const hash = s => crypto.createHash('sha1').update(s).digest('hex').slice(0, 16);
const IMAGE = /\.(png|jpe?g|webp|gif|avif)$/i;
export const IMAGE_TYPES = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/gif': 'gif', 'image/avif': 'avif' };

const README = `# Game ideas

This folder is the data of the Gamify app. Everything is plain text, Markdown for what you write and YAML for settings, so people and AI tools can read and edit it directly. The app picks up changes when its window gets focus. It also writes this file, so keep notes of your own somewhere else.

Each game has a folder in \`games/\`, named with an id. The \`title\` in its \`game.yaml\` says which game it is.

- \`inbox.md\`: quick thoughts that are not sorted yet, one list item each.
- \`games/<id>/game.yaml\`: the facts about the game: title, pitch, status, genre and platform.
- \`games/<id>/<section>.md\`: one page of the design document, such as ${SECTIONS.slice(0, 3).map(s => `\`${s.id}.md\``).join(', ')}. Any \`.md\` file you add to a game's folder becomes a section.
- \`games/<id>/boards/<section>/<name>.md\`: the cards on a section's board, one file per card. Game mechanics are normally in \`boards/mechanics/\`.
- \`games/<id>/images/\`: pictures used in the notes, linked like \`![note](images/name.png)\`.

Pages are made of boxes. A \`## heading\`, a text, a table, a paragraph of pictures, and a list of colors like \`- \`\`#ff8f6b\`\` name\` each become one. Boxes next to each other are written between \`<!-- row -->\` and \`<!-- /row -->\`, with \`<!-- next -->\` between them. A \`<!-- field -->\` or \`<!-- choices: ... -->\` line comes before \`**Name:** value\`; with choices, the value should be one of them. \`<!-- container -->\` to \`<!-- /container -->\` is a frame around the boxes between them, and \`<!-- text -->\` is an empty box waiting for text: replace it with the text. Keep the other comments when you edit a file. An empty heading is a question nobody answered yet: write below it instead of adding it again.

- \`games/<id>/decisions.md\`: what was decided and why. Do not suggest changing these.
- \`games/<id>/template.yaml\`: only present when this game has its own setup. It lists the sections, the headings they start with and the board columns. Read it first.
- \`templates/\`: setups that can be used for new games, one YAML file each.
- \`controls/\`: groups of boxes people made to reuse on their pages, one YAML file each. \`boxes\` is written like a page. Changing one does not change the copies already on pages.

Card files start with these fields:

\`\`\`yaml
---
title: Fishing rod
status: planned        # idea, planned, building or done, unless template.yaml lists other columns
priority: high         # high, medium, low
depends_on: [oxygen-system]   # file names of other cards on the same board, without .md
---
\`\`\`

A \`## Done when\` heading holds a checklist (\`- [ ] ...\`) that says when the card is finished. After building it, tick its items and set its \`status\` to the finished column, normally \`done\`.
`;

export function createStore(root) {
  fs.mkdirSync(root, { recursive: true });
  const readme = path.join(root, 'README.md');
  // Always describes the files as this version writes them.
  if (!fs.existsSync(readme) || fs.readFileSync(readme, 'utf8').replace(/\r\n/g, '\n') !== README) fs.writeFileSync(readme, README);

  const safe = name => {
    if (typeof name !== 'string' || !/^[^.\\/:*?"<>|\x00-\x1f][^\\/:*?"<>|\x00-\x1f]*$/.test(name)) throw new HttpError(400, 'That name is not allowed.');
    return name;
  };
  // Named with ids, so a path never changes when a game gets a new name.
  const gamesDir = path.join(root, 'games');
  const gameDir = g => {
    const dir = path.join(gamesDir, safe(g));
    if (!fs.existsSync(path.join(dir, 'game.yaml'))) throw new HttpError(404, 'This game does not exist.');
    return dir;
  };
  const write = (file, text) => {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const tmp = `${file}.tmp`;
    fs.writeFileSync(tmp, text);
    fs.renameSync(tmp, file);
  };
  // Pages and cards are Markdown with fields at the top. The facts about a game, setups and controls are only fields, so they are YAML.
  const isYaml = file => file.endsWith('.yaml');
  const readDoc = file => {
    if (!fs.existsSync(file)) return { data: {}, body: '', version: 'new' };
    const raw = fs.readFileSync(file, 'utf8');
    const version = hash(raw);
    const text = raw.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n');
    const m = isYaml(file) ? [text, text, ''] : /^---\n(?:([\s\S]*?)\n)??---[ \t]*(?:\n|$)([\s\S]*)$/.exec(text);
    if (!m) return { data: {}, body: text.trim(), version };
    try {
      const data = YAML.parse(m[1] ?? '') ?? {};
      if (typeof data !== 'object' || Array.isArray(data)) throw new Error('expected "name: value" lines');
      return { data, body: m[2].trim(), version };
    } catch (e) {
      const name = path.basename(file);
      return { data: {}, body: isYaml(file) ? '' : text, version, error: `${isYaml(file) ? name : `The fields at the top of ${name}`} cannot be read: ${e.message.split('\n')[0]}` };
    }
  };
  const writeDoc = (file, { data = {}, body = '' }) => {
    if (isYaml(file)) {
      const setup = path.basename(file) === 'template.yaml' || path.dirname(file) === templatesDir;
      const note = !setup ? '' : `${TEMPLATE_NOTE.replace(/^/gm, '# ')}\n\n`;
      write(file, note + YAML.stringify(data, { lineWidth: 0 }));
    } else {
      const front = Object.keys(data).length ? `---\n${YAML.stringify(data)}---\n\n` : '';
      write(file, `${front}${body.trim()}\n`);
    }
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
  const cardDir = (dir, board) => {
    if (!validId(board)) throw new HttpError(400, 'That name is not allowed.');
    return path.join(dir, 'boards', board);
  };
  const cards = folder => list(folder).filter(e => e.isFile() && e.name.endsWith('.md'))
    .map(e => ({ slug: e.name.slice(0, -3), ...readDoc(path.join(folder, e.name)) }));
  const boards = dir => Object.fromEntries(list(path.join(dir, 'boards')).filter(e => e.isDirectory() && validId(e.name)).map(e => [e.name, cards(path.join(dir, 'boards', e.name))]));
  const images = dir => list(path.join(dir, 'images')).filter(e => e.isFile() && IMAGE.test(e.name)).map(e => e.name);
  // The facts about the game, its setup, the standard sections, the ones this game added, and every other Markdown file in its folder.
  const docs = dir => {
    const out = { game: readDoc(path.join(dir, 'game.yaml')), template: readDoc(path.join(dir, 'template.yaml')) };
    const files = list(dir).filter(e => e.isFile() && e.name.endsWith('.md')).map(e => e.name.slice(0, -3)).filter(validId);
    const added = asList(out.template.data.sections).map(s => s?.id).filter(validId);
    for (const id of new Set([...SECTIONS.map(s => s.id), ...added, ...files])) out[id] = readDoc(path.join(dir, `${id}.md`));
    return out;
  };
  const slugs = () => list(gamesDir).filter(e => e.isDirectory() && fs.existsSync(path.join(gamesDir, e.name, 'game.yaml'))).map(e => e.name);
  const need = (v, what) => {
    if (typeof v !== 'string' || !v.trim()) throw new HttpError(400, `${what} is required.`);
    return v.trim();
  };

  const templatesDir = path.join(root, 'templates');
  const templateFile = t => {
    const file = path.join(templatesDir, `${safe(t)}.yaml`);
    if (!fs.existsSync(file)) throw new HttpError(404, 'This template does not exist any more.');
    return file;
  };
  const readTemplate = t => {
    const doc = readDoc(templateFile(t));
    if (doc.error) throw new HttpError(422, `${doc.error}. Fix the file in a text editor first.`);
    return doc;
  };
  const yamlFiles = dir => list(dir).filter(e => e.isFile() && e.name.endsWith('.yaml'));
  const controlsDir = path.join(root, 'controls');
  // The editor treats a control like a page. Without `boxes`, nobody edited it yet.
  const asPage = ({ data: { boxes, ...data }, ...doc }) => ({ ...doc, data: { ...data, ...(boxes === undefined ? {} : { own_boxes: true }) }, body: String(boxes ?? '').trim() });
  const controlFile = c => {
    const file = path.join(controlsDir, `${safe(c)}.yaml`);
    if (!fs.existsSync(file)) throw new HttpError(404, 'This control does not exist any more.');
    return file;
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
      const dir = path.join(gamesDir, slug);
      const { data, error } = readDoc(path.join(dir, 'game.yaml'));
      const game = { docs: { template: readDoc(path.join(dir, 'template.yaml')) }, boards: boards(dir) };
      const all = templateOf(game).filter(hasBoard);
      const progress = all.map(s => {
        const columns = columnsOf(game, s.id);
        const kinds = cardsOf(game, s.id).map(f => columnFor(columns, f.data.status).kind).filter(k => k !== 'cut');
        return { title: s.title, total: kinds.length, done: kinds.filter(k => k === 'done').length };
      }).filter(p => p.total);
      const folders = [dir, ...Object.keys(game.boards).map(b => path.join(dir, 'boards', b))];
      return { slug, dir: dir.replace(/\\/g, '/'), data, error, statuses: statusesOf(game), boards: all.map(s => ({ id: s.id, title: s.title })), progress,
        updated: Math.max(...folders.flatMap(d => list(d).filter(e => e.isFile()).map(e => fs.statSync(path.join(d, e.name)).mtimeMs))) };
    }).sort((a, b) => b.updated - a.updated),

    createGame({ title, pitch = '', genre = '', start, template }) {
      title = need(title, 'A title');
      if (start && !Object.hasOwn(STARTS, start)) throw new HttpError(400, 'Unknown way to start a game.');
      // Read first, so a missing or broken template never leaves half a game behind.
      const from = template ? { docs: { template: readTemplate(template) } } : null;
      const setup = from ? { sections: templateOf(from), ...(from.docs.template.data.statuses ? { statuses: statusesOf(from) } : {}) } : start ? { sections: STARTS[start].sections() } : null;
      const slug = crypto.randomUUID();
      if (setup) writeDoc(path.join(gamesDir, slug, 'template.yaml'), { data: setup });
      writeDoc(path.join(gamesDir, slug, 'game.yaml'), { data: {
        title, pitch: String(pitch).trim(), status: from ? statusesOf(from)[0] : 'idea', genre: String(genre).trim(), platform: '',
        created: new Date().toISOString().slice(0, 10) } });
      return { slug };
    },
    listTemplates: () => yamlFiles(templatesDir).map(e => {
      const slug = e.name.slice(0, -5), doc = readDoc(path.join(templatesDir, e.name));
      return { slug, title: String(doc.data.title || slug), error: doc.error, sections: templateOf({ docs: { template: doc } }).map(s => s.title) };
    }).sort((a, b) => a.title.localeCompare(b.title)),
    saveTemplate({ game, title, replace }) {
      title = need(title, 'A name');
      const g = api.getGame(game);
      if (g.docs.template.error) throw new HttpError(422, `${g.docs.template.error}. Fix the file in a text editor first.`);
      const old = sameName(title);
      if (old && !replace) throw new HttpError(409, 'There is already a template with this name.');
      if (old) trash(templateFile(old.slug));
      fs.mkdirSync(templatesDir, { recursive: true });
      const slug = old?.slug ?? unique(templatesDir, slugify(title, 'template'), '.yaml').slice(0, -5);
      writeDoc(path.join(templatesDir, `${slug}.yaml`), { data: { title, ...setupOf(g) } });
      return { slug };
    },
    renameTemplate(t, title) {
      title = need(title, 'A name');
      const doc = readTemplate(t);
      if (sameName(title, t)) throw new HttpError(409, 'There is already a template with this name.');
      writeDoc(templateFile(t), { data: { ...doc.data, title } });
    },
    deleteTemplate: t => trash(templateFile(t)),

    // Groups of boxes that people made themselves.
    listControls: () => yamlFiles(controlsDir).map(e => ({ slug: e.name.slice(0, -5), ...asPage(readDoc(path.join(controlsDir, e.name))) }))
      .sort((a, b) => String(a.data.title || a.slug).localeCompare(String(b.data.title || b.slug))),
    createControl({ title }) {
      title = need(title, 'A name');
      const slug = unique(controlsDir, slugify(title, 'control'), '.yaml').slice(0, -5);
      return { slug, ...asPage(writeDoc(path.join(controlsDir, `${slug}.yaml`), { data: { title } })) };
    },
    saveControl(c, { data, body, version }) {
      const file = controlFile(c), { own_boxes, ...rest } = data ?? {};
      if (typeof body !== 'string') throw new HttpError(400, 'Invalid document.');
      try { return { slug: c, ...asPage(saveDoc(file, { data: { ...rest, ...(own_boxes || body ? { boxes: body.trim() } : {}) }, body: '', version })) }; }
      catch (e) { if (e.extra?.current) e.extra.current = asPage(e.extra.current); throw e; }
    },
    deleteControl: c => trash(controlFile(c)),

    getGame(g) {
      const dir = gameDir(g);
      return { slug: g, path: dir, dir: dir.replace(/\\/g, '/'), boards: boards(dir), images: images(dir),
        docs: docs(dir) };
    },
    // The only way to change game.yaml.
    saveDetails(g, fields) {
      const dir = gameDir(g), file = path.join(dir, 'game.yaml'), doc = readDoc(file), title = need(fields.title, 'A name');
      if (doc.error) throw new HttpError(422, `${doc.error}. Fix the file in a text editor first.`);
      const data = { ...doc.data, title };
      for (const k of ['pitch', 'status', 'genre', 'platform', 'cover']) if (typeof fields[k] === 'string') data[k] = fields[k].trim();
      if (!data.cover) delete data.cover;
      if (Array.isArray(fields.statuses)) {
        const own = path.join(dir, 'template.yaml'), t = readDoc(own);
        if (t.error) throw new HttpError(422, `${t.error}. Fix the file in a text editor first.`);
        writeDoc(own, { data: { ...t.data, statuses: fields.statuses.map(String) } });
      }
      writeDoc(file, { data });
      return { slug: g };
    },
    deleteGame: g => trash(gameDir(g)),
    saveGameDoc(g, id, doc) {
      const dir = gameDir(g);
      if (id === 'game') throw new HttpError(400, 'The details of a game have their own editor.');
      if (!Object.hasOwn(docs(dir), id)) throw new HttpError(404, 'This section does not exist.');
      return saveDoc(path.join(dir, id === 'template' ? 'template.yaml' : `${id}.md`), doc);
    },
    deleteSection(g, id) {
      const dir = gameDir(g), file = path.join(dir, `${safe(id)}.md`);
      if (!validId(id)) throw new HttpError(400, 'This section cannot be deleted.');
      if (fs.existsSync(file)) trash(file);
      const folder = cardDir(gameDir(g), id);
      if (fs.existsSync(folder)) trash(folder);
    },
    createFeature(g, { title, body = '', status }, board) {
      const dir = cardDir(gameDir(g), board), game = api.getGame(g);
      title = need(title, 'A name');
      const section = templateOf(game).find(s => s.id === board);
      if (!section || !hasBoard(section)) throw new HttpError(404, 'This board does not exist any more.');
      status ??= firstColumn(columnsOf(game, board)).id;
      const slug = unique(dir, slugify(title, 'card'), '.md').slice(0, -3);
      return { slug, ...writeDoc(path.join(dir, `${slug}.md`), { data: { title, status, priority: 'medium', depends_on: [] }, body: String(body) }) };
    },
    saveFeature(g, f, doc, board) {
      const file = path.join(cardDir(gameDir(g), board), `${safe(f)}.md`);
      if (!fs.existsSync(file)) throw new HttpError(404, 'This card was deleted or renamed outside the app.');
      return { slug: f, ...saveDoc(file, doc) };
    },
    deleteFeature(g, f, board) {
      const dir = cardDir(gameDir(g), board), file = path.join(dir, `${safe(f)}.md`);
      if (!fs.existsSync(file)) throw new HttpError(404, 'This card does not exist.');
      trash(file);
      for (const other of cards(dir)) {
        const deps = asList(other.data.depends_on);
        if (!other.error && deps.includes(f)) writeDoc(path.join(dir, `${other.slug}.md`), { data: { ...other.data, depends_on: deps.filter(d => d !== f) }, body: other.body });
      }
    },
    addImage(g, name, type, bytes) {
      const ext = IMAGE_TYPES[type];
      if (!ext || !Buffer.isBuffer(bytes) || !bytes.length) throw new HttpError(415, 'Use a PNG, JPG, WebP, GIF or AVIF image.');
      const dir = path.join(gameDir(g), 'images');
      fs.mkdirSync(dir, { recursive: true });
      const file = unique(dir, slugify(String(name).replace(/\.[^.]*$/, ''), 'image'), `.${ext}`);
      fs.writeFileSync(path.join(dir, file), bytes);
      return { file };
    },
    imagePath(g, name) {
      const file = path.join(gameDir(g), 'images', safe(name));
      if (!IMAGE.test(name) || !fs.existsSync(file)) throw new HttpError(404, 'This image does not exist.');
      return file;
    },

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
        text = text.replace(/<!--[\s\S]*?-->\n?/g, '');
        const all = fold(`${title}\n${text}`);
        if (!words.every(w => all.includes(w))) return;
        const line = text.split('\n').find(l => !l.startsWith('#') && words.some(w => fold(l).includes(w))) ?? '';
        out.push({ ...entry, title, snippet: line.trim().slice(0, 160), rank: words.every(w => fold(title).includes(w)) ? 0 : 1 });
      };
      for (const slug of slugs()) {
        const game = api.getGame(slug), d = game.docs.game.data, name = String(d.title || 'Untitled'), sections = templateOf(game);
        // Questions without an answer are not worth finding.
        const written = (id, body) => {
          const asked = sections.find(s => s.id === id)?.questions.map(q => q.q) ?? [], p = parseBody(body);
          return serializeBody({ ...p, blocks: p.blocks.filter(b => b.body || !asked.includes(b.heading)) });
        };
        test({ game: slug }, name, [d.pitch, d.genre, d.platform].filter(Boolean).join('\n'));
        const titles = new Map(sections.map(s => [s.id, s.title]));
        for (const [id, doc] of Object.entries(game.docs)) {
          if (id === 'game' || id === 'template') continue;
          if (doc.body) test({ game: slug, gameTitle: name, section: id }, titles.get(id) ?? id, written(id, doc.body));
        }
        for (const b of Object.keys(game.boards)) {
          for (const f of cardsOf(game, b)) test({ game: slug, gameTitle: name, section: b, feature: f.slug }, String(f.data.title || f.slug), f.body);
        }
      }
      for (const i of api.inbox()) test({ inbox: true }, 'Inbox', i.text);
      return out.sort((a, b) => a.rank - b.rank).slice(0, 40);
    },
  };
  return api;
}
