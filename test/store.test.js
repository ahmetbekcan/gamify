import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createStore } from '../server/store.js';
import { createApp } from '../server/app.js';
import { parseBody, serializeBody, setBlock, parseChecklist, serializeChecklist } from '../shared/markdown.js';
import { buildContext, contextParts } from '../shared/context.js';

const temp = t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gamify-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
};

test('Markdown survives a round trip and code fences do not split', () => {
  const md = 'Intro\n\n## One\n\n```\n## not a heading\n```\n\n## Two\n\ntext';
  assert.equal(serializeBody(parseBody(md)), md);
  assert.equal(parseBody(serializeBody({ intro: '', blocks: [{ heading: 'A', body: '```\nopen' }, { heading: 'B', body: 'x' }] })).blocks.length, 2);
  assert.deepEqual(setBlock([{ heading: 'c', body: '3' }], 'a', '1', ['a', 'b', 'c']).map(b => b.heading), ['a', 'c']);
  const list = '- [ ] one\n- [x] two\n\nnote';
  assert.equal(serializeChecklist(parseChecklist(list)), list);
});

test('games, features and conflicts', t => {
  const dir = temp(t), s = createStore(dir);
  const { slug } = s.createGame({ title: 'Işık Şehri', pitch: 'yes: "quoted" # text' });
  assert.equal(slug, 'isik-sehri');
  assert.equal(s.createGame({ title: 'Işık Şehri' }).slug, 'isik-sehri-2');
  const doc = s.getGame(slug).docs.game;
  assert.equal(doc.data.pitch, 'yes: "quoted" # text');
  const saved = s.saveGameDoc(slug, 'game', { ...doc, body: '## Who is it for?\n\nMe' });
  assert.throws(() => s.saveGameDoc(slug, 'game', { ...doc, body: 'old' }), e => e.status === 409 && e.extra.current.version === saved.version);

  const a = s.createFeature(slug, { title: 'Oxygen' }), b = s.createFeature(slug, { title: 'Rod' });
  s.saveFeature(slug, b.slug, { ...b, data: { ...b.data, depends_on: ['oxygen'], status: 'done' } });
  assert.deepEqual([s.listGames().find(g => g.slug === slug)].map(g => [g.done, g.total])[0], [1, 2]);
  s.deleteFeature(slug, a.slug);
  assert.deepEqual(s.getGame(slug).features[0].data.depends_on, []);
  assert.equal(fs.readdirSync(path.join(dir, '.trash')).length, 1);
  assert.throws(() => s.getGame('../x'), e => e.status === 400);
  assert.equal(s.search('ISIK')[0].game, slug);
});

test('a file with broken fields is reported and never overwritten', t => {
  const dir = temp(t), s = createStore(dir);
  const { slug } = s.createGame({ title: 'G' });
  const file = path.join(dir, slug, 'features', 'bad.md');
  fs.mkdirSync(path.dirname(file));
  fs.writeFileSync(file, '---\ntitle: [oops\n---\n\ntext');
  const f = s.getGame(slug).features[0];
  assert.ok(f.error);
  assert.throws(() => s.saveFeature(slug, 'bad', { data: {}, body: 'x', version: f.version }), e => e.status === 422);
});

test('inbox keeps multi-line thoughts', t => {
  const s = createStore(temp(t));
  s.addInbox('first\n\n- nested\nend');
  s.addInbox('second');
  assert.deepEqual(s.inbox().map(i => i.text), ['second', 'first\n\n- nested\nend']);
  s.removeInbox(s.inbox()[0].id);
  assert.equal(s.inbox().length, 1);
});

test('AI context includes indirect dependencies and tolerates loops', t => {
  const s = createStore(temp(t));
  const { slug } = s.createGame({ title: 'G', pitch: 'A pitch' });
  for (const [n, d] of [['A', 'b'], ['B', 'c'], ['C', 'a'], ['D', '']]) {
    const f = s.createFeature(slug, { title: n, body: `about ${n}` });
    s.saveFeature(slug, f.slug, { ...f, data: { ...f.data, depends_on: d ? [d] : [] } });
  }
  const g = s.getGame(slug);
  const text = buildContext(g, 'a', contextParts(g, 'a').filter(p => p.on).map(p => p.id));
  for (const w of ['A pitch', 'about A', 'about B', 'about C']) assert.ok(text.includes(w), w);
  assert.ok(!text.includes('about D'));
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
