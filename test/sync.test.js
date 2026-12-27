import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createStore } from '../server/store.js';
import { createSync, parseGitHubUrl } from '../server/sync.js';

const ME = { name: 'Me', email: 'me@users.noreply.github.com' };
function setup(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gamify-sync-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5 }));
  const url = path.join(dir, 'remote.git');
  execFileSync('git', ['init', '-q', '--bare', '-b', 'main', url]);
  const computer = (name, options) => {
    const root = path.join(dir, name);
    return { root, store: createStore(root), sync: createSync(root, { parseUrl: u => u, isPublic: async () => false, ...options }) };
  };
  return { dir, url, computer, remote: (...a) => execFileSync('git', [`--git-dir=${url}`, ...a]).toString() };
}
// Both computers have one game.
const id = c => c.store.listGames()[0].slug;
const edit = (c, body, g = id(c)) => c.store.saveGameDoc(g, 'overview', { ...c.store.getGame(g).docs.overview, body });
const body = (c, g = id(c)) => c.store.getGame(g).docs.overview.body;
async function pair(t) {
  const s = setup(t), a = s.computer('a'), b = s.computer('b');
  a.store.createGame({ title: 'G' });
  edit(a, '## One\n\nx\n\n## Two\n\ny\n\n## Three\n\nz');
  await a.sync.connect({ url: s.url, ...ME });
  await b.sync.connect({ url: s.url, ...ME });
  return { ...s, a, b };
}

// Each test has its own folders, so they can run side by side.
describe('sync', { concurrency: 4 }, () => {
test('only GitHub links are accepted', () => {
  for (const u of ['https://github.com/me/my.ideas', 'git@github.com:me/my.ideas.git', ' https://github.com/me/my.ideas/ ']) assert.equal(parseGitHubUrl(u), 'https://github.com/me/my.ideas.git');
  for (const u of ['', 'https://evil.example/a/b', 'https://token@github.com/a/b', '--upload-pack=x', 'https://github.com/a/..', 'https://github.com/a/b/tree/main']) assert.throws(() => parseGitHubUrl(u), u);
});

test('two computers exchange ideas, and separate edits combine', async t => {
  const { a, b, remote } = await pair(t);
  assert.ok(body(b).includes('## One'));
  assert.equal((await b.sync.status()).pending, false);
  edit(a, body(a).replace('x', 'x from a'));
  edit(b, body(b).replace('z', 'z from b'));
  b.store.addInbox('thought');
  assert.equal((await b.sync.status()).pending, true);
  await a.sync.sync();
  assert.equal((await b.sync.sync()).result, 'done');
  await a.sync.sync();
  assert.ok(body(a).includes('x from a') && body(a).includes('z from b'));
  assert.equal(a.store.inbox()[0].text, 'thought');
  assert.deepEqual([...new Set(remote('log', '--format=%ae %ce', 'main').trim().split('\n'))], [`${ME.email} ${ME.email}`]);
});

for (const side of ['mine', 'theirs']) test(`a clash asks first, then keeps "${side}" and the other edits`, async t => {
  const { a, b } = await pair(t);
  edit(a, body(a).replace('x', 'from a'));
  edit(b, body(b).replace('x', 'from b').replace('z', 'z from b'));
  await a.sync.sync();
  const r = await b.sync.sync();
  assert.equal(r.result, 'conflict');
  assert.deepEqual(r.files.map(f => [f.path, f.clashes]), [[`games/${id(b)}/overview.md`, [{ mine: 'from b', theirs: 'from a' }]]]);
  assert.ok(body(b).includes('from b') && !body(b).includes('<<<<'), 'files are untouched while asking');
  const choices = { [`games/${id(b)}/overview.md`]: side };
  assert.equal((await b.sync.sync({ key: 'old', choices })).result, 'conflict', 'outdated answers are ignored');
  assert.equal((await b.sync.sync({ key: r.key, choices })).result, 'done');
  assert.ok(body(b).includes(side === 'mine' ? 'from b' : 'from a') && body(b).includes('z from b'));
  await a.sync.sync();
  assert.equal(body(a), body(b));
});

test('deleted on one computer, edited on the other', async t => {
  const { a, b } = await pair(t);
  const g = id(a);
  a.store.deleteGame(g);
  b.store.saveDetails(g, { title: 'G', pitch: 'still needed' });
  await a.sync.sync();
  const r = await b.sync.sync();
  assert.equal(r.files[0].theirsDeleted, true);
  await b.sync.sync({ key: r.key, choices: { [`games/${g}/game.yaml`]: 'mine' } });
  await a.sync.sync();
  assert.equal(a.store.getGame(g).docs.game.data.pitch, 'still needed');
});

test('a game renamed on one computer, edited on the other', async t => {
  const { a, b } = await pair(t);
  a.store.saveDetails(id(a), { title: 'Moon Farm' });
  edit(b, body(b).replace('z', 'z from b'));
  b.store.saveGameDoc(id(b), 'audio', { data: {}, body: 'loud', version: 'new' });
  await a.sync.sync();
  assert.equal((await b.sync.sync()).result, 'done');
  await a.sync.sync();
  for (const c of [a, b]) {
    assert.deepEqual(c.store.listGames().map(g => g.data.title), ['Moon Farm']);
    assert.ok(body(c).includes('z from b'));
    assert.equal(c.store.getGame(id(c)).docs.audio.body, 'loud');
  }
});

test('public repos are refused on connect and on every later sync', async t => {
  const s = setup(t);
  let isPublic = true;
  const c = s.computer('a', { isPublic: async () => isPublic });
  await assert.rejects(c.sync.connect({ url: s.url, ...ME }), /public/);
  isPublic = false;
  await c.sync.connect({ url: s.url, ...ME });
  const before = s.remote('rev-parse', 'main');
  isPublic = true;
  c.store.addInbox('secret');
  await assert.rejects(c.sync.sync(), /public/);
  assert.equal(s.remote('rev-parse', 'main'), before);
});

test('unrelated repos, other Git folders and the trash are left alone', async t => {
  const s = setup(t), code = path.join(s.dir, 'code');
  execFileSync('git', ['clone', '-q', s.url, code], { stdio: 'ignore' });
  fs.writeFileSync(path.join(code, 'package.json'), '{}');
  const inCode = (...a) => execFileSync('git', ['-C', code, '-c', 'user.name=x', '-c', 'user.email=x@x', ...a]);
  inCode('add', '-A'); inCode('commit', '-qm', 'code'); inCode('push', '-q', 'origin', 'HEAD:main');
  const a = s.computer('a');
  await assert.rejects(a.sync.connect({ url: s.url, ...ME }), /something other/);
  assert.equal((await a.sync.status()).connected, false);
  assert.ok(!fs.existsSync(path.join(a.root, 'package.json')));

  // An ideas folder inside another repo must not use that repo.
  const inner = createSync(path.join(code, 'ideas'));
  createStore(path.join(code, 'ideas'));
  assert.deepEqual([(await inner.status()).connected, (await inner.status()).foreign], [false, undefined]);
  assert.equal((await createSync(code).status()).foreign, true);

  const empty = path.join(s.dir, 'empty.git');
  execFileSync('git', ['init', '-q', '--bare', empty]);
  const { slug } = a.store.createGame({ title: 'Gone' });
  a.store.deleteGame(slug);
  await a.sync.connect({ url: empty, ...ME });
  assert.equal(execFileSync('git', [`--git-dir=${empty}`, 'ls-tree', '-r', '--name-only', 'main']).toString().trim(), 'README.md');
  await a.sync.disconnect();
  assert.equal((await a.sync.status()).connected, false);
});
});
