import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createStore } from '../server/store.js';
import { isVisible, newSectionId, templateOf } from '../shared/gdd.js';
import { buildContext, contextParts } from '../shared/context.js';
import { renameBlocks, setBlock } from '../shared/markdown.js';

function setup(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gamify-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const s = createStore(dir), { slug } = s.createGame({ title: 'G' });
  const write = (name, text) => fs.writeFileSync(path.join(dir, slug, name), text);
  const change = fn => { const g = s.getGame(slug), d = g.docs.template; return s.saveGameDoc(slug, 'template', { ...d, data: { sections: fn(templateOf(g)) } }); };
  const visible = () => { const g = s.getGame(slug); return templateOf(g).filter(x => isVisible(g, x)).map(x => x.id); };
  return { dir, s, slug, write, change, visible };
}

test('games without a template look as before', t => {
  const { s, slug, write, visible } = setup(t);
  assert.deepEqual(visible(), ['overview', 'core-loop', 'decisions']);
  write('audio.md', 'loud');
  write('game.md', '---\ntitle: G\nsections: [story]\n---\n');
  assert.deepEqual(visible(), ['overview', 'core-loop', 'story', 'audio', 'decisions']);
  s.createFeature(slug, { title: 'Jump' });
  assert.ok(visible().includes('mechanics'));
});

test('custom, hidden and reordered sections', t => {
  const { s, slug, change, visible, write } = setup(t);
  assert.throws(() => s.saveGameDoc(slug, 'multiplayer', { data: {}, body: 'x', version: 'new' }), e => e.status === 404);
  change(l => [l[0], { id: 'multiplayer', title: 'Çok oyunculu', show: true, mode: 'page', questions: [] }, ...l.slice(1).map(x => ({ ...x, show: x.id === 'core-loop' ? false : x.show }))]);
  s.saveGameDoc(slug, 'multiplayer', { data: {}, body: 'co-op for two', version: 'new' });
  write('core-loop.md', 'secret loop');
  assert.deepEqual(visible(), ['overview', 'multiplayer', 'decisions']);
  const g = s.getGame(slug), text = buildContext(g, undefined, contextParts(g).map(p => p.id));
  assert.ok(text.includes('# Çok oyunculu\n\nco-op for two') && !text.includes('secret loop'));
  assert.equal(s.search('co-op')[0].title, 'Çok oyunculu');
  assert.equal(newSectionId(g, 'Multiplayer'), 'multiplayer-2');
  assert.equal(newSectionId(g, 'Game'), 'game-2');
  assert.throws(() => s.deleteSection(slug, 'core-loop'), e => e.status === 400);
  assert.throws(() => s.deleteSection(slug, 'game'), e => e.status === 400);
  s.deleteSection(slug, 'multiplayer');
});

test('a new card brings back a hidden board', t => {
  const { s, slug, change, visible } = setup(t);
  change(l => l.map(x => x.id === 'mechanics' ? { ...x, title: 'Features', show: false } : x));
  s.createFeature(slug, { title: 'Jump' });
  assert.ok(visible().includes('mechanics'));
  assert.equal(s.listGames()[0].board, 'Features');
});

test('extra files become sections', t => {
  const { s, slug, write } = setup(t);
  write('boss-notes.md', 'big');
  const x = templateOf(s.getGame(slug)).at(-1);
  assert.deepEqual([x.id, x.title, x.mode, x.show], ['boss-notes', 'Boss notes', 'page', true]);
});

test('templates written by hand cannot break the app', t => {
  const { s, slug, write, visible } = setup(t);
  write('template.md', '---\nsections:\n  - id: ../../evil\n  - id: game\n  - id: 5\n  - just text\n  - id: lore\n    show: true\n    questions: [Who rules?, {hint: no name}]\n  - id: lore\n  - null\n---\n');
  assert.deepEqual(visible(), ['overview', 'lore']);
  assert.deepEqual(templateOf(s.getGame(slug)).find(x => x.id === 'lore').questions, [{ q: 'Who rules?', hint: '' }]);
  assert.ok(!Object.keys(s.getGame(slug).docs).some(k => k.includes('evil')));
  write('template.md', '---\nsections: [oops\n---\n');
  assert.ok(s.getGame(slug).docs.template.error);
  assert.deepEqual(visible(), ['overview', 'core-loop', 'decisions']);
});

test('renaming questions keeps every answer', () => {
  const b = (heading, body) => ({ heading, body });
  assert.deepEqual(renameBlocks([b('A', '1'), b('B', '2')], new Map([['A', 'B'], ['B', 'A']])), [b('B', '1'), b('A', '2')]);
  assert.deepEqual(renameBlocks([b('A', '1'), b('Mine', '2')], new Map([['A', 'Mine']])), [b('Mine', '1\n\n2')]);
  assert.deepEqual(setBlock([b('A', '1'), b('A', '2')], 'A', 'x'), [b('A', 'x'), b('A', '2')]);
});
