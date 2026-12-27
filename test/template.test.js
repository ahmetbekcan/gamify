import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createStore } from '../server/store.js';
import { hasContent, missingStandard, newSectionId, statusesOf, templateOf } from '../shared/gdd.js';
import { pageText, parseBody, setBlock } from '../shared/markdown.js';
import { parseBoxes } from '../shared/boxes.js';

function setup(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gamify-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const s = createStore(dir), { slug } = s.createGame({ title: 'G' });
  const write = (name, text) => fs.writeFileSync(path.join(dir, 'games', slug, name), text);
  const change = fn => { const g = s.getGame(slug), d = g.docs.template; return s.saveGameDoc(slug, 'template', { ...d, data: { sections: fn(templateOf(g)) } }); };
  const visible = () => { const g = s.getGame(slug); return templateOf(g).map(x => x.id); };
  return { dir, s, slug, write, change, visible };
}

const ALL = ['overview', 'core-loop', 'mechanics', 'progression', 'story', 'levels', 'art-direction', 'audio', 'ui-controls', 'technical', 'roadmap', 'decisions'];

test('a guided game has every standard section', t => {
  assert.deepEqual(setup(t).visible(), ALL);
});

test('custom, removed and reordered sections', t => {
  const { s, slug, change, visible, write } = setup(t);
  assert.throws(() => s.saveGameDoc(slug, 'multiplayer', { data: {}, body: 'x', version: 'new' }), e => e.status === 404);
  change(l => [l[0], { id: 'multiplayer', title: 'Çok oyunculu', questions: [] }, ...l.filter(x => ['story', 'decisions'].includes(x.id)).reverse()]);
  s.saveGameDoc(slug, 'multiplayer', { data: {}, body: 'co-op for two', version: 'new' });
  assert.deepEqual(visible(), ['overview', 'multiplayer', 'decisions', 'story']);
  const g = s.getGame(slug);
  assert.equal(s.search('co-op')[0].title, 'Çok oyunculu');
  assert.equal(newSectionId(g, 'Multiplayer'), 'multiplayer-2');
  assert.equal(newSectionId(g, 'Game'), 'game-2');
  assert.throws(() => s.deleteSection(slug, 'game'), e => e.status === 400);
  s.deleteSection(slug, 'multiplayer');
  write('audio.md', 'loud');
  assert.ok(visible().includes('audio'), 'written text is never invisible');
});

test('deleting a standard section', t => {
  const { dir, s, slug, change, visible } = setup(t);
  s.createFeature(slug, { title: 'Jump' }, 'mechanics');
  s.saveGameDoc(slug, 'audio', { data: {}, body: 'loud', version: 'new' });
  for (const id of ['mechanics', 'audio', 'story']) { s.deleteSection(slug, id); change(l => l.filter(x => x.id !== id)); }
  assert.deepEqual(visible(), ALL.filter(x => !['mechanics', 'audio', 'story'].includes(x)));
  assert.equal(fs.readdirSync(path.join(dir, '.trash')).length, 2);
  assert.throws(() => s.createFeature(slug, { title: 'x' }, 'mechanics'), e => e.status === 404);
  assert.equal(missingStandard(templateOf(s.getGame(slug)), 'audio ').id, 'audio');
});

test('extra files become sections', t => {
  const { s, slug, write } = setup(t);
  write('boss-notes.md', 'big');
  const x = templateOf(s.getGame(slug)).at(-1);
  assert.deepEqual([x.id, x.title, x.questions], ['boss-notes', 'Boss notes', []]);
});

test('templates written by hand cannot break the app', t => {
  const { s, slug, write, visible } = setup(t);
  write('template.yaml', 'sections:\n  - id: ../../evil\n  - id: game\n  - id: 5\n  - just text\n  - id: lore\n    questions: [Who rules?, {note: no name}]\n  - id: lore\n  - null\n');
  assert.deepEqual(visible(), ['lore']);
  assert.deepEqual(templateOf(s.getGame(slug)).find(x => x.id === 'lore').questions, [{ q: 'Who rules?' }]);
  assert.ok(!Object.keys(s.getGame(slug).docs).some(k => k.includes('evil')));
  write('template.yaml', 'sections: [oops\n');
  assert.ok(s.getGame(slug).docs.template.error);
  assert.deepEqual(visible(), ALL);
});

test('the overview is a section like any other', t => {
  const { dir, s, slug, change, visible } = setup(t);
  s.saveGameDoc(slug, 'overview', { data: { own_boxes: true }, body: '## Hook\n\nmoon cows', version: 'new' });
  change(l => [...l.slice(1), l[0]]);
  assert.equal(visible().at(-1), 'overview');
  change(l => l.filter(x => x.id !== 'overview'));
  assert.ok(visible().includes('overview'), 'written text is never invisible');
  s.deleteSection(slug, 'overview');
  assert.ok(!visible().includes('overview'));
  assert.equal(s.getGame(slug).docs.game.data.title, 'G');
  const bin = path.join(dir, '.trash'), file = fs.readdirSync(bin).find(f => f.endsWith('overview.md'));
  assert.ok(fs.readFileSync(path.join(bin, file), 'utf8').includes('moon cows'));
  change(() => []);
  assert.deepEqual(visible(), []);
});

test('questions are only the headings a page starts with', t => {
  const { s, slug } = setup(t);
  const qs = ['A', 'B', 'C'].map(q => ({ q })), page = (body, data = {}) => pageText({ data, ...parseBody(body) }, { questions: qs });
  assert.equal(page(''), '## A\n\n## B\n\n## C');
  assert.equal(page('hi\n\n## Mine\n\n1\n\n## B\n\n2'), 'hi\n\n## A\n\n## Mine\n\n1\n\n## B\n\n2\n\n## C');
  assert.equal(page('## B\n\n2', { own_boxes: true }), '## B\n\n2');
  assert.equal(page('', { own_boxes: true }), '', 'an emptied page stays empty');
  s.saveGameDoc(slug, 'audio', { data: { own_boxes: true }, body: '## Songs\n\n## Voices', version: 'new' });
  assert.equal(hasContent(s.getGame(slug), 'audio'), false);
  assert.equal(s.search('voices').length, 0);
  assert.equal(s.search('songs').length, 1);
  const tpl = s.saveTemplate({ game: slug, title: 'T' }).slug, next = s.getGame(s.createGame({ title: 'N', template: tpl }).slug);
  assert.deepEqual(templateOf(next).find(x => x.id === 'audio').questions, [{ q: 'Songs' }, { q: 'Voices' }]);
  assert.equal(templateOf(next).find(x => x.id === 'story').questions.length, 4);
});

test('a heading that is in a file twice', () => {
  const b = (heading, body) => ({ heading, body });
  assert.deepEqual(setBlock([b('A', '1'), b('A', '2')], 'A', 'x'), [b('A', 'x'), b('A', '2')]);
});

test('a template keeps the layout of a page, and its choices, but nothing written', t => {
  const { s, slug } = setup(t);
  const body = 'secret\n\n## Hero\n\n<!-- row -->\n\n<!-- choices: Easy | Hard -->\n**Level:** Hard\n\n<!-- next -->\n\n<!-- field -->\n**Genre:** secret\n\n<!-- /row -->\n\n| Item | Cost |\n| --- | --- |\n| secret | 5 |\n\n![secret](images/secret.png)';
  s.saveGameDoc(slug, 'story', { data: { own_boxes: true }, body, version: 'new' });
  const g = s.getGame(slug), sections = templateOf(g);
  s.saveGameDoc(slug, 'template', { ...g.docs.template, data: { sections, statuses: ['Dream', 'Real'] } });
  assert.equal(hasContent(s.getGame(slug), 'story'), true);
  const n = s.getGame(s.createGame({ title: 'N', template: s.saveTemplate({ game: slug, title: 'T' }).slug }).slug);
  assert.ok(!JSON.stringify(n).includes('secret'));
  const story = templateOf(n).find(x => x.id === 'story');
  assert.equal(pageText({ data: {}, intro: '', blocks: [] }, story), '<!-- text -->\n\n## Hero\n\n<!-- row -->\n\n<!-- choices: Easy | Hard -->\n**Level:**\n\n<!-- next -->\n\n<!-- field -->\n**Genre:**\n\n<!-- /row -->\n\n| Item | Cost |\n| --- | --- |\n|  |  |\n\n<!-- pictures -->');
  assert.deepEqual([statusesOf(n), n.docs.game.data.status], [['Dream', 'Real'], 'Dream']);
});

test('controls people made are kept as files', t => {
  const { dir, s } = setup(t);
  const c = s.createControl({ title: 'Karakter' });
  const saved = s.saveControl(c.slug, { ...c, body: '<!-- pictures -->' });
  assert.throws(() => s.saveControl(c.slug, { ...c, body: 'old' }), e => e.status === 409);
  assert.deepEqual(s.listControls().map(x => [x.slug, x.data.title, x.body, x.version]), [['karakter', 'Karakter', '<!-- pictures -->', saved.version]]);
  assert.equal(s.createControl({ title: 'Karakter' }).slug, 'karakter-2');
  assert.throws(() => s.saveControl('../x', c), e => e.status === 400);
  s.deleteControl('karakter');
  assert.equal(s.listControls().length, 1);
  assert.ok(fs.readdirSync(path.join(dir, '.trash')).some(f => f.endsWith('karakter.yaml')));
});

test('standard sections start with ordinary boxes and follow the same rules', t => {
  const { s, slug, change, visible } = setup(t);
  const start = id => pageText({ data: {}, intro: '', blocks: [] }, templateOf(s.getGame(slug)).find(x => x.id === id));
  const types = id => parseBoxes(start(id)).map(r => r.map(b => b.type).join('+')).join();
  assert.ok(types('overview').startsWith('field+select,field,field+field,heading,text'));
  assert.ok(types('art-direction').startsWith('heading,pictures,heading,palette,heading,text'));
  assert.deepEqual([types('decisions'), types('mechanics')], ['table', '']);
  // Saving a page as it starts is no content, a value is.
  for (const id of ['overview', 'decisions', 'art-direction']) {
    const d = s.saveGameDoc(slug, id, { data: { own_boxes: true }, body: start(id), version: 'new' });
    assert.equal(hasContent(s.getGame(slug), id), false, id);
    s.saveGameDoc(slug, id, { ...d, body: `${start(id)}\n\nmoon` });
    assert.equal(hasContent(s.getGame(slug), id), true, id);
  }
  change(l => l.map(x => x.id === 'mechanics' ? { ...x, board: false } : x));
  change(l => l);
  assert.equal(templateOf(s.getGame(slug)).find(x => x.id === 'mechanics').board, false);
  change(l => l.filter(x => x.id !== 'mechanics'));
  assert.ok(!visible().includes('mechanics'));
});
