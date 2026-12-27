import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createStore } from '../server/store.js';
import { createApp } from '../server/app.js';
import { parseBody, serializeBody, setBlock, parseChecklist, serializeChecklist } from '../shared/markdown.js';

const temp = t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gamify-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
};

test('Markdown survives a round trip and code fences do not split', () => {
  const md = 'Intro\n\n## One\n\n```\n## not a heading\n```\n\n## Two\n\ntext';
  assert.equal(serializeBody(parseBody(md)), md);
  assert.equal(parseBody(serializeBody({ intro: '', blocks: [{ heading: 'A', body: '```\nopen' }, { heading: 'B', body: 'x' }] })).blocks.length, 2);
  assert.deepEqual(setBlock([{ heading: 'c', body: '3' }], 'a', '1').map(b => b.heading), ['c', 'a']);
  const list = '- [ ] one\n- [x] two\n\nnote';
  assert.equal(serializeChecklist(parseChecklist(list)), list);
});

test('games, features and conflicts', t => {
  const dir = temp(t), s = createStore(dir);
  const { slug } = s.createGame({ title: 'Işık Şehri', pitch: 'yes: "quoted" # text' });
  assert.match(slug, /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/);
  assert.ok(fs.existsSync(path.join(dir, 'games', slug, 'game.yaml')));
  assert.notEqual(s.createGame({ title: 'Işık Şehri' }).slug, slug);
  const doc = s.getGame(slug).docs.game;
  assert.equal(doc.data.pitch, 'yes: "quoted" # text');
  assert.throws(() => s.saveGameDoc(slug, 'game', doc), e => e.status === 400);
  const page = s.getGame(slug).docs.overview, saved = s.saveGameDoc(slug, 'overview', { ...page, body: '## Who is it for?\n\nMe' });
  assert.throws(() => s.saveGameDoc(slug, 'overview', { ...page, body: 'old' }), e => e.status === 409 && e.extra.current.version === saved.version);

  const a = s.createFeature(slug, { title: 'Oxygen' }, 'mechanics'), b = s.createFeature(slug, { title: 'Rod' }, 'mechanics');
  s.saveFeature(slug, b.slug, { ...b, data: { ...b.data, depends_on: ['oxygen'], status: 'done' } }, 'mechanics');
  assert.deepEqual([s.listGames().find(g => g.slug === slug)].map(g => g.progress)[0], [{ title: 'Mechanics', done: 1, total: 2 }]);
  s.deleteFeature(slug, a.slug, 'mechanics');
  assert.deepEqual(s.getGame(slug).boards.mechanics[0].data.depends_on, []);
  assert.equal(fs.readdirSync(path.join(dir, '.trash')).length, 1);
  assert.throws(() => s.getGame('../x'), e => e.status === 400);
  assert.ok(s.search('ISIK').some(h => h.game === slug));
});

test('a file with broken fields is reported and never overwritten', t => {
  const dir = temp(t), s = createStore(dir);
  const { slug } = s.createGame({ title: 'G' });
  const file = path.join(dir, 'games', slug, 'boards', 'mechanics', 'bad.md');
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, '---\ntitle: [oops\n---\n\ntext');
  const f = s.getGame(slug).boards.mechanics[0];
  assert.ok(f.error);
  assert.throws(() => s.saveFeature(slug, 'bad', { data: {}, body: 'x', version: f.version }, 'mechanics'), e => e.status === 422);
});

test('inbox keeps multi-line thoughts', t => {
  const s = createStore(temp(t));
  s.addInbox('first\n\n- nested\nend');
  s.addInbox('second');
  assert.deepEqual(s.inbox().map(i => i.text), ['second', 'first\n\n- nested\nend']);
  s.removeInbox(s.inbox()[0].id);
  assert.equal(s.inbox().length, 1);
});

test('other websites cannot write', async t => {
  const server = createApp(createStore(temp(t))).listen(0, '127.0.0.1');
  t.after(() => server.close());
  await new Promise(r => server.once('listening', r));
  const url = `http://127.0.0.1:${server.address().port}/api/inbox`;
  const post = origin => fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', origin }, body: '{"text":"x"}' });
  assert.equal((await post('http://evil.example')).status, 403);
  assert.equal((await post(new URL(url).origin)).status, 200);
});

test('only the details change game.yaml, and the folder keeps its name', t => {
  const dir = temp(t), s = createStore(dir), { slug } = s.createGame({ title: 'Moon Farm', pitch: 'cows' });
  s.saveGameDoc(slug, 'overview', { data: { own_boxes: true }, body: 'mine', version: 'new' });
  assert.ok(fs.readFileSync(path.join(dir, 'games', slug, 'game.yaml'), 'utf8').startsWith('title: Moon Farm\npitch: cows\n'));
  s.saveDetails(slug, { title: ' Sun Farm ', genre: 'cozy', cover: '', created: 'never', statuses: ['dream', 'real'] });
  assert.deepEqual(fs.readdirSync(path.join(dir, 'games')), [slug]);
  const g = s.getGame(slug);
  assert.deepEqual([g.docs.game.data.title, g.docs.game.data.pitch, g.docs.game.data.genre, g.docs.overview.body], ['Sun Farm', 'cows', 'cozy', 'mine']);
  assert.notEqual(g.docs.game.data.created, 'never');
  assert.deepEqual(s.listGames()[0].statuses, ['dream', 'real']);
  assert.throws(() => s.saveDetails(slug, { title: ' ' }), e => e.status === 400);
});

test('dashes at the end of a line do not cut off the fields', t => {
  const dir = temp(t), s = createStore(dir), start = 'a | b\n--- | ---\n1 | 2';
  const c = s.createControl({ title: 'Foo ---' });
  assert.deepEqual([c.data.title, c.body], ['Foo ---', '']);
  const { slug } = s.createGame({ title: 'G ---' }), d = s.getGame(slug).docs;
  assert.equal(d.game.data.title, 'G ---');
  const { data } = s.saveGameDoc(slug, 'template', { ...d.template, data: { sections: [{ id: 'a', start }, { id: 'b' }] } });
  assert.deepEqual([data.sections[0].start, data.sections.length], [start, 2]);
  const read = text => { fs.writeFileSync(path.join(dir, 'games', slug, 'x.md'), text); const { data, body } = s.getGame(slug).docs.x; return [data, body]; };
  assert.deepEqual(read('---\n---\n\nhi\n\n---\n\nend'), [{}, 'hi\n\n---\n\nend']);
  assert.deepEqual(read('---\na: 1\n---\nhi\n---\nend'), [{ a: 1 }, 'hi\n---\nend']);
});

test('controls and setups are YAML that people can read', t => {
  const dir = temp(t), s = createStore(dir), read = (...p) => fs.readFileSync(path.join(dir, ...p), 'utf8');
  const c = s.createControl({ title: 'Hero' });
  assert.equal(c.data.own_boxes, undefined);
  assert.equal(read('controls', 'hero.yaml'), 'title: Hero\n');
  const body = `<!-- choices: A | B -->\n**Side:**\n\n| a |\n| --- |\n| ${'long '.repeat(40)}|\n\n    code: # not a comment`;
  const saved = s.saveControl('hero', { ...c, data: { ...c.data, own_boxes: true }, body });
  assert.deepEqual([saved.body, saved.data], [body, { title: 'Hero', own_boxes: true }]);
  assert.ok(read('controls', 'hero.yaml').startsWith('title: Hero\nboxes: |-\n  <!-- choices: A | B -->\n  **Side:**\n\n  | a |'));
  assert.throws(() => s.saveControl('hero', c), e => e.status === 409 && e.extra.current.body === body);
  const empty = s.saveControl('hero', { ...saved, body: '' });
  assert.deepEqual([empty.body, empty.data.own_boxes], ['', true], 'an emptied control stays empty');
  const { slug } = s.createGame({ title: 'G', start: 'minimal' });
  s.saveTemplate({ game: slug, title: 'T' });
  for (const text of [read('games', slug, 'template.yaml'), read('templates', 't.yaml')]) assert.ok(text.startsWith('# This file says') && text.includes('\nsections:\n  - id: overview\n'));
  // Notes never repeat, also after many saves.
  const d = s.getGame(slug).docs.template;
  s.saveGameDoc(slug, 'template', d);
  assert.equal(read('games', slug, 'template.yaml').split('This file says').length, 2);
});
