import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createStore } from '../server/store.js';
import { BOARD_COLUMNS, cardsOf, columnsOf, newSectionId, templateOf } from '../shared/gdd.js';

function setup(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gamify-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const s = createStore(dir), { slug } = s.createGame({ title: 'G' });
  const change = fn => { const g = s.getGame(slug), d = g.docs.template; s.saveGameDoc(slug, 'template', { ...d, data: { ...d.data, sections: fn(templateOf(g)) } }); };
  change(l => [...l, { id: 'art-tasks', title: 'Art to make', show: true, board: true, columns: [{ id: 'need', title: 'Needed' }, { id: 'in', title: 'In game', kind: 'done' }] }]);
  return { dir, s, slug, change };
}

test('each board has its own cards, columns and progress', t => {
  const { dir, s, slug } = setup(t);
  assert.equal(s.createFeature(slug, { title: 'Hero' }, 'art-tasks').data.status, 'need');
  const tree = s.createFeature(slug, { title: 'Tree', status: 'in' }, 'art-tasks');
  s.createFeature(slug, { title: 'Hero' }, 'mechanics');
  const g = s.getGame(slug);
  assert.deepEqual([cardsOf(g, 'art-tasks').length, cardsOf(g, 'mechanics').length], [2, 1]);
  assert.ok(fs.existsSync(path.join(dir, 'games', slug, 'boards', 'art-tasks', 'hero.md')));
  assert.deepEqual(s.listGames()[0].progress, [{ title: 'Mechanics', total: 1, done: 0 }, { title: 'Art to make', total: 2, done: 1 }]);
  s.saveFeature(slug, 'tree', { ...tree, body: 'tall oak' }, 'art-tasks');
  assert.deepEqual([s.search('oak')[0]].map(h => [h.section, h.feature]), [['art-tasks', 'tree']]);
  s.deleteFeature(slug, 'hero', 'art-tasks');
  assert.equal(cardsOf(s.getGame(slug), 'mechanics').length, 1);
});

test('unknown boards and unsafe names are refused', t => {
  const { s, slug } = setup(t);
  assert.throws(() => s.createFeature(slug, { title: 'x' }, 'audio'), e => e.status === 404);
  for (const b of ['..', '../..', 'a/b', '.git', 'game']) assert.throws(() => s.createFeature(slug, { title: 'x' }, b), e => e.status === 400, b);
});

test('turning a board off keeps cards, deleting the section moves them to the trash', t => {
  const { dir, s, slug, change } = setup(t);
  s.createFeature(slug, { title: 'Hero' }, 'art-tasks');
  change(l => l.map(x => x.id === 'art-tasks' ? { ...x, board: false } : x));
  assert.equal(cardsOf(s.getGame(slug), 'art-tasks').length, 1);
  s.deleteSection(slug, 'art-tasks');
  change(l => l.filter(x => x.id !== 'art-tasks'));
  assert.equal(cardsOf(s.getGame(slug), 'art-tasks').length, 0);
  assert.ok(fs.readdirSync(path.join(dir, '.trash')).some(f => f.endsWith('art-tasks')));
});

test('a board made by hand shows up, and its name is not reused', t => {
  const { dir, s, slug } = setup(t);
  fs.mkdirSync(path.join(dir, 'games', slug, 'boards', 'bug-list'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'games', slug, 'boards', 'bug-list', 'jump.md'), 'too high');
  const g = s.getGame(slug), x = templateOf(g).at(-1);
  assert.deepEqual([x.title, x.board], ['Bug list', true]);
  assert.deepEqual(columnsOf(g, 'bug-list'), BOARD_COLUMNS);
  assert.equal(newSectionId(g, 'Bug list'), 'bug-list-2');
});

test('templates carry boards without cards', t => {
  const { s, slug } = setup(t);
  s.createFeature(slug, { title: 'Hero', body: 'blue cape' }, 'art-tasks');
  const n = s.getGame(s.createGame({ title: 'N', template: s.saveTemplate({ game: slug, title: 'T' }).slug }).slug);
  assert.deepEqual(columnsOf(n, 'art-tasks').map(c => c.title), ['Needed', 'In game']);
  assert.equal(cardsOf(n, 'art-tasks').length, 0);
});

test('pictures are in one folder', t => {
  const { s, slug } = setup(t);
  const { file } = s.addImage(slug, 'my pic.png', 'image/png', Buffer.from('x'));
  assert.equal(s.getGame(slug).images.length, 1);
  assert.ok(fs.existsSync(s.imagePath(slug, file)));
  assert.throws(() => s.imagePath(slug, '../game.yaml'), e => e.status === 400);
});
