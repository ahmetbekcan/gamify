import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createStore } from '../server/store.js';
import { columnFor, columnsOf, isVisible, newColumnId, templateOf } from '../shared/gdd.js';

function setup(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gamify-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const s = createStore(dir);
  const visible = g => { const x = s.getGame(g); return templateOf(x).filter(y => isVisible(x, y)).map(y => y.id); };
  const change = (g, data) => { const d = s.getGame(g).docs.template; return s.saveGameDoc(g, 'template', { ...d, data: { ...d.data, ...data } }); };
  return { dir, s, visible, change };
}
const COLUMNS = [{ id: 'todo', title: 'To do' }, { id: 'test', title: 'Testing' }, { id: 'ship', title: 'Shipped', kind: 'done' }, { id: 'no', title: 'Nope', kind: 'cut' }];

test('built-in ways to start', t => {
  const { s, visible } = setup(t);
  const make = o => visible(s.createGame({ title: 'G', ...o }).slug);
  assert.deepEqual(make({}), ['overview', 'core-loop', 'decisions']);
  assert.deepEqual(make({ start: 'minimal' }), ['overview', 'mechanics']);
  assert.deepEqual(make({ start: 'blank' }), ['overview']);
  assert.throws(() => make({ start: 'constructor' }), e => e.status === 400);
});

test('a template carries the setup but no ideas', t => {
  const { dir, s, visible, change } = setup(t);
  const { slug } = s.createGame({ title: 'First', pitch: 'secret pitch' });
  change(slug, { sections: [...templateOf(s.getGame(slug)), { id: 'marketing', title: 'Marketing', show: true, mode: 'page', questions: [] }], columns: COLUMNS });
  s.saveGameDoc(slug, 'marketing', { data: {}, body: 'secret plan', version: 'new' });
  s.saveGameDoc(slug, 'audio', { data: {}, body: 'secret sound', version: 'new' });
  const tpl = s.saveTemplate({ game: slug, title: 'Jam' }).slug;
  const text = fs.readFileSync(path.join(dir, 'templates', `${tpl}.md`), 'utf8');
  assert.ok(!text.includes('secret') && text.includes('Marketing'));

  const second = s.createGame({ title: 'Second', template: tpl }).slug;
  assert.deepEqual(visible(second), visible(slug));
  assert.deepEqual(columnsOf(s.getGame(second)), COLUMNS);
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
  fs.writeFileSync(path.join(dir, 'templates', 'bad.md'), '---\ntitle: [oops\n---\n');
  assert.ok(s.listTemplates().find(x => x.slug === 'bad').error);
  assert.throws(() => s.createGame({ title: 'X', template: 'bad' }), e => e.status === 422);
  assert.throws(() => s.createGame({ title: 'X', template: '../game' }), e => e.status === 400);
  const g = s.createGame({ title: 'Templates' }).slug;
  assert.notEqual(g, 'templates');
  assert.equal(s.listTemplates().length, 3);
});

test('custom columns drive progress and new cards', t => {
  const { s, change } = setup(t);
  const { slug } = s.createGame({ title: 'G' });
  change(slug, { columns: COLUMNS });
  assert.equal(s.createFeature(slug, { title: 'A' }).data.status, 'todo');
  s.createFeature(slug, { title: 'B', status: 'ship' });
  s.createFeature(slug, { title: 'C', status: 'no' });
  s.createFeature(slug, { title: 'D', status: 'Testing' });
  const g = s.listGames()[0];
  assert.deepEqual([g.done, g.total], [1, 3]);
  const cols = columnsOf(s.getGame(slug));
  assert.deepEqual(['Testing', 'planned', undefined].map(x => columnFor(cols, x).id), ['test', 'todo', 'todo']);
  assert.equal(newColumnId(cols, 'Test'), 'test-2');
  for (const columns of [[], 'x', [null, 5], [{ id: 'a', kind: 'cut' }]]) { change(slug, { columns }); assert.ok(columnsOf(s.getGame(slug)).some(c => c.kind !== 'cut')); }
});
