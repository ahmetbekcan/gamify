import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createStore } from '../server/store.js';
import { columnFor, columnsOf, newColumnId, templateOf } from '../shared/gdd.js';

function setup(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gamify-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const s = createStore(dir);
  const visible = g => { const x = s.getGame(g); return templateOf(x).map(y => y.id); };
  const change = (g, data) => { const d = s.getGame(g).docs.template; return s.saveGameDoc(g, 'template', { ...d, data: { ...d.data, ...data } }); };
  return { dir, s, visible, change };
}
const COLUMNS = [{ id: 'todo', title: 'To do' }, { id: 'test', title: 'Testing' }, { id: 'ship', title: 'Shipped', kind: 'done' }, { id: 'no', title: 'Nope', kind: 'cut' }];

test('built-in ways to start', t => {
  const { s, visible } = setup(t);
  const make = o => visible(s.createGame({ title: 'G', ...o }).slug);
  assert.equal(make({}).length, 12);
  assert.deepEqual(make({ start: 'minimal' }), ['overview', 'mechanics']);
  assert.deepEqual(make({ start: 'blank' }), ['overview']);
  assert.throws(() => make({ start: 'constructor' }), e => e.status === 400);
});

test('a template carries the setup but no ideas', t => {
  const { dir, s, visible, change } = setup(t);
  const { slug } = s.createGame({ title: 'First', pitch: 'secret pitch' });
  change(slug, { sections: [...templateOf(s.getGame(slug)).map(x => x.id === 'mechanics' ? { ...x, columns: COLUMNS } : x), { id: 'marketing', title: 'Marketing', show: true, questions: [] }] });
  s.saveGameDoc(slug, 'marketing', { data: {}, body: 'secret plan', version: 'new' });
  s.saveGameDoc(slug, 'audio', { data: {}, body: 'secret sound', version: 'new' });
  const tpl = s.saveTemplate({ game: slug, title: 'Jam' }).slug;
  const text = fs.readFileSync(path.join(dir, 'templates', `${tpl}.yaml`), 'utf8');
  assert.ok(!text.includes('secret') && text.includes('Marketing'));

  const second = s.createGame({ title: 'Second', template: tpl }).slug;
  assert.deepEqual(visible(second), visible(slug));
  assert.deepEqual(columnsOf(s.getGame(second), 'mechanics'), COLUMNS);
  s.deleteTemplate(tpl);
  assert.ok(visible(second).includes('marketing'), 'games keep their own copy');
  assert.throws(() => s.createGame({ title: 'Third', template: tpl }), e => e.status === 404);
  assert.deepEqual(s.listGames().map(g => g.data.title).sort(), ['First', 'Second'], 'no half-made game');
});

test('template names, replacing and broken files', t => {
  const { dir, s } = setup(t);
  const { slug } = s.createGame({ title: 'G' });
  const a = s.saveTemplate({ game: slug, title: 'Jam' }).slug;
  assert.throws(() => s.saveTemplate({ game: slug, title: 'JAM' }), e => e.status === 409);
  assert.equal(s.saveTemplate({ game: slug, title: 'Jam', replace: true }).slug, a);
  const b = s.saveTemplate({ game: slug, title: 'Puzzle' }).slug;
  assert.throws(() => s.renameTemplate(b, 'jam'), e => e.status === 409);
  s.renameTemplate(b, 'Bulmaca');
  assert.deepEqual(s.listTemplates().map(x => x.title), ['Bulmaca', 'Jam']);
  fs.writeFileSync(path.join(dir, 'templates', 'bad.yaml'), 'title: [oops\n');
  assert.ok(s.listTemplates().find(x => x.slug === 'bad').error);
  assert.throws(() => s.createGame({ title: 'X', template: 'bad' }), e => e.status === 422);
  assert.throws(() => s.createGame({ title: 'X', template: '../game' }), e => e.status === 400);
  assert.equal(s.listTemplates().length, 3);
});

test('custom columns drive progress and new cards', t => {
  const { s, change } = setup(t);
  const { slug } = s.createGame({ title: 'G' });
  const columns = list => change(slug, { sections: [{ id: 'mechanics', columns: list }] });
  columns(COLUMNS);
  assert.equal(s.createFeature(slug, { title: 'A' }, 'mechanics').data.status, 'todo');
  s.createFeature(slug, { title: 'B', status: 'ship' }, 'mechanics');
  s.createFeature(slug, { title: 'C', status: 'no' }, 'mechanics');
  s.createFeature(slug, { title: 'D', status: 'Testing' }, 'mechanics');
  const g = s.listGames()[0];
  assert.deepEqual(g.progress, [{ title: 'Mechanics', done: 1, total: 3 }]);
  const cols = columnsOf(s.getGame(slug), 'mechanics');
  assert.deepEqual(['Testing', 'planned', undefined].map(x => columnFor(cols, x).id), ['test', 'todo', 'todo']);
  assert.equal(newColumnId(cols, 'Test'), 'test-2');
  for (const bad of [[], 'x', [null, 5], [{ id: 'a', kind: 'cut' }]]) { columns(bad); assert.ok(columnsOf(s.getGame(slug), 'mechanics').some(c => c.kind !== 'cut')); }
});
