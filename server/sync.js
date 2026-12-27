// Syncs the ideas folder with a private GitHub repo, using the Git installed on this computer.
// Merges are prepared inside Git's own storage. Idea files only change in the last step, and Git
// refuses that step if it would overwrite something written in the meantime.
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { HttpError } from './store.js';

const REMOTE = 'refs/remotes/origin/main';

export function parseGitHubUrl(text) {
  const m = /^(?:https:\/\/(?:www\.)?github\.com\/|git@github\.com:|ssh:\/\/git@github\.com\/)([A-Za-z0-9][A-Za-z0-9-]*)\/([A-Za-z0-9._-]+?)(?:\.git)?\/?$/.exec(String(text ?? '').trim());
  if (!m || /^\.+$/.test(m[2])) throw new HttpError(400, 'Paste the link of a GitHub repo, such as https://github.com/name/my-game-ideas');
  return `https://github.com/${m[1]}/${m[2]}.git`;
}

// Asks GitHub without signing in: only a public repo answers 200. Anything unclear stops the sync.
export async function isPublicOnGitHub(url) {
  let status;
  try { status = (await fetch(`${url}/info/refs?service=git-upload-pack`, { signal: AbortSignal.timeout(15000) })).status; }
  catch { throw new HttpError(502, 'GitHub cannot be reached. Check your internet connection and try again.'); }
  if (status === 200) return true;
  if (status === 401 || status === 404) return false;
  throw new HttpError(502, `Could not check whether the repo is private (GitHub answered ${status}). Nothing was uploaded. Try again later.`);
}

function explain(stderr, timedOut) {
  if (timedOut) return 'GitHub took too long to answer. If a sign-in window opened, finish it there and try again.';
  if (/GH007/.test(stderr)) return 'GitHub blocked the upload because it would show your private email. Disconnect, then connect again with your noreply address.';
  if (/repository .*not found|Repository not found/i.test(stderr)) return 'This repo was not found, or the GitHub account you signed in with cannot open it.';
  if (/Authentication failed|could not read (Username|Password)|terminal prompts disabled/i.test(stderr)) return 'The GitHub sign-in was not completed. Try again and finish it in the window that opens.';
  if (/error: 403|Permission .*denied|Write access/i.test(stderr)) return 'Your GitHub account is not allowed to change this repo.';
  if (/Could not resolve host|unable to access|timed out|Connection/i.test(stderr)) return 'GitHub cannot be reached. Check your internet connection and try again.';
  if (/non-fast-forward|fetch first|\[rejected\]/i.test(stderr)) return 'Another computer synced at the same moment. Sync again.';
  return `Git reported a problem: ${stderr.trim().split('\n').filter(l => !/^(hint|warning):/.test(l)).slice(-2).join(' ') || 'unknown error'}`;
}

export function createSync(root, { parseUrl = parseGitHubUrl, isPublic = isPublicOnGitHub } = {}) {
  const gitDir = path.join(root, '.git');
  const env = { ...process.env, LC_ALL: 'C', GIT_TERMINAL_PROMPT: '0', GIT_ASKPASS: '', SSH_ASKPASS: '', GIT_OPTIONAL_LOCKS: '0' };
  for (const k of ['GIT_DIR', 'GIT_WORK_TREE', 'GIT_INDEX_FILE']) delete env[k];
  let running = false;

  const run = (args, { ok = [0], extraEnv, timeout = 60000 } = {}) => new Promise((resolve, reject) => {
    execFile('git', args, { cwd: root, encoding: 'buffer', maxBuffer: 2 ** 28, env: { ...env, ...extraEnv }, timeout }, (err, out, stderr) => {
      const code = err ? err.code : 0;
      if (code === 'ENOENT') return reject(new HttpError(400, 'Git is not installed on this computer.'));
      if (!ok.includes(code)) return reject(new HttpError(502, explain(stderr.toString(), err.killed)));
      resolve({ code, out, text: out.toString().trim() });
    });
  });
  // The folder is always named explicitly, so Git can never pick up a repo in a parent folder.
  const git = (args, opts) => run([`--git-dir=${gitDir}`, `--work-tree=${root}`, ...args], opts);
  const config = async key => (await git(['config', '--local', '--get', key], { ok: [0, 1] })).text;
  const commitId = async ref => (await git(['rev-parse', '-q', '--verify', `${ref}^{commit}`], { ok: [0, 1] })).text;
  const isAncestor = async (a, b) => (await git(['merge-base', '--is-ancestor', a, b], { ok: [0, 1] })).code === 0;
  const paths = async args => (await git([...args, '-z'])).out.toString().split('\0').filter(Boolean);

  async function status() {
    const base = { dir: root.replace(/\\/g, '/'), git: false, connected: false };
    let version;
    try { version = (await run(['--version'])).text; } catch { return base; }
    const [, major, minor] = /(\d+)\.(\d+)/.exec(version) ?? [];
    if (!(major > 2 || (+major === 2 && minor >= 38))) return { ...base, oldGit: version };
    base.git = true;
    if (!fs.existsSync(gitDir)) return base;
    if (await config('gamify.managed') !== 'true') return { ...base, foreign: true };
    const url = await config('remote.origin.url');
    const saved = { ...base, name: await config('user.name'), email: await config('user.email') };
    if (!url) return saved;
    const head = await commitId('HEAD'), remote = await commitId(REMOTE);
    const dirty = (await git(['status', '--porcelain'])).text !== '';
    return { ...saved, connected: true, url, lastSync: await config('gamify.lastsync') || null, pending: dirty || !head || head !== remote };
  }

  const blob = async oid => (await git(['cat-file', 'blob', oid])).out;

  // Merges one file that changed on both sides. `side` decides only the parts that clash.
  async function mergeFile(stages, side, tmp) {
    const [base, mine, theirs] = await Promise.all([1, 2, 3].map(n => stages[n] ? blob(stages[n].oid) : null));
    if (!mine || !theirs || [base, mine, theirs].some(b => b?.includes(0))) return null;
    const files = ['mine', 'base', 'theirs'].map(n => path.join(tmp, n));
    [mine, base ?? Buffer.alloc(0), theirs].forEach((b, i) => fs.writeFileSync(files[i], b));
    const codes = Array.from({ length: 128 }, (_, i) => i);
    return (await git(['merge-file', '-p', ...(side ? [side === 'mine' ? '--ours' : '--theirs'] : []), ...files], { ok: codes })).out;
  }

  function clashes(merged) {
    const list = [];
    let part = null;
    for (const line of merged.toString().split(/\r?\n/)) {
      if (line.startsWith('<<<<<<< ')) { list.push({ mine: [], theirs: [] }); part = 'mine'; }
      else if (part === 'mine' && line === '=======') part = 'theirs';
      else if (part === 'theirs' && line.startsWith('>>>>>>> ')) part = null;
      else if (part) list.at(-1)[part].push(line);
    }
    return list.map(c => ({ mine: c.mine.join('\n').trim(), theirs: c.theirs.join('\n').trim() }));
  }

  // Returns { commit } or, when the user has to choose, { files }.
  async function merge(head, theirs, choices) {
    const { out } = await git(['merge-tree', '--write-tree', '--allow-unrelated-histories', '-z', head, theirs], { ok: [0, 1] });
    const [tree, ...rest] = out.toString().split('\0');
    const conflicts = new Map();
    for (const entry of rest) {
      const m = /^(\d+) ([0-9a-f]+) ([123])\t([\s\S]+)$/.exec(entry);
      if (!m) break;
      if (!conflicts.has(m[4])) conflicts.set(m[4], {});
      conflicts.get(m[4])[m[3]] = { mode: m[1], oid: m[2] };
    }
    // The generated README is the same for everyone, so it is never worth a question.
    const sideOf = file => file === 'README.md' ? 'mine' : choices[file];
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'gamify-merge-'));
    try {
      const open = [...conflicts].filter(([file]) => !['mine', 'theirs'].includes(sideOf(file)));
      if (open.length) {
        const files = [];
        for (const [file, stages] of conflicts) {
          if (file === 'README.md') continue;
          const merged = await mergeFile(stages, null, tmp);
          files.push({ path: file, clashes: merged ? clashes(merged) : [], mineDeleted: !stages[2], theirsDeleted: !stages[3] });
        }
        return { files };
      }
      let result = tree;
      if (conflicts.size) {
        const index = { extraEnv: { GIT_INDEX_FILE: path.join(tmp, 'index') } };
        await git(['read-tree', tree], index);
        for (const [file, stages] of conflicts) {
          const side = sideOf(file), pick = stages[side === 'mine' ? 2 : 3];
          await git(['update-index', '--force-remove', '--', file], index);
          if (!pick) continue;
          const merged = await mergeFile(stages, side, tmp);
          let oid = pick.oid;
          if (merged) {
            fs.writeFileSync(path.join(tmp, 'merged'), merged);
            oid = (await git(['hash-object', '-w', '--no-filters', path.join(tmp, 'merged')])).text;
          }
          await git(['update-index', '--add', '--cacheinfo', `${pick.mode},${oid},${file}`], index);
        }
        result = (await git(['write-tree'], index)).text;
      }
      return { commit: (await git(['commit-tree', result, '-p', head, '-p', theirs, '-m', 'Combine changes from two computers'])).text };
    } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
  }

  async function checkPrivate(url) {
    if (await isPublic(url)) throw new HttpError(403, 'This repo is public, so everyone could read your ideas. Nothing was uploaded. Make it private in its GitHub settings, or use another repo.');
  }
  const fetchRemote = () => git(['fetch', '-q', '--prune', '--no-tags', 'origin'], { timeout: 300000 });

  // Stops someone from mixing their ideas into an unrelated project.
  async function checkContents() {
    const branches = (await git(['for-each-ref', '--format=%(refname)', 'refs/remotes/origin'])).text;
    if (!branches) return;
    const files = await commitId(REMOTE) ? await paths(['ls-tree', '-r', '--name-only', REMOTE]) : null;
    const starter = f => /^(README(\.md)?|LICENSE(\.\w+)?|\.gitignore)$/i.test(f);
    if (!files || !(files.every(starter) || files.some(f => f === 'inbox.md' || /^games\/[^/]+\/game\.yaml$/.test(f)))) {
      throw new HttpError(400, 'This repo already contains something other than Gamify ideas. Use an empty repo.');
    }
  }

  async function syncNow({ key, choices = {} } = {}) {
    await git(['add', '-A']);
    if ((await git(['status', '--porcelain'])).text) await git(['commit', '-q', '--no-verify', '--no-gpg-sign', '-m', 'Update ideas']);
    await fetchRemote();
    const before = await commitId('HEAD'), theirs = await commitId(REMOTE);
    let target = before;
    if (theirs && !await isAncestor(theirs, before)) {
      if (await isAncestor(before, theirs)) target = theirs;
      else {
        // Answers only count for the exact versions the user was shown.
        const current = `${before}:${theirs}`;
        const merged = await merge(before, theirs, key === current ? choices ?? {} : {});
        if (merged.files) return { result: 'conflict', key: current, files: merged.files };
        target = merged.commit;
      }
      try { await git(['merge', '-q', '--ff-only', '--no-verify', target]); }
      catch { throw new HttpError(409, 'Something was edited during the sync. Nothing was lost. Sync again.'); }
    }
    if (target !== theirs) await git(['push', '-q', '--no-verify', 'origin', `${target}:refs/heads/main`], { timeout: 300000 });
    await git(['config', '--local', 'gamify.lastsync', new Date().toISOString()]);
    return { result: 'done',
      received: target === before ? 0 : (await paths(['diff', '--name-only', before, target])).length,
      sent: (await paths(theirs ? ['diff', '--name-only', theirs, target] : ['ls-tree', '-r', '--name-only', target])).length };
  }

  const exclusive = fn => async arg => {
    if (running) throw new HttpError(409, 'A sync is already running.');
    running = true;
    try { return await fn(arg ?? {}); } finally { running = false; }
  };

  return {
    status,
    connect: exclusive(async ({ url, name, email }) => {
      url = parseUrl(url);
      name = String(name ?? '').trim();
      email = String(email ?? '').trim();
      if (!name || /[<>\n]/.test(name)) throw new HttpError(400, 'Enter a name for the saved versions.');
      if (!/^[^\s<>@]+@[^\s<>@]+$/.test(email)) throw new HttpError(400, 'Enter an email address for the saved versions.');
      const s = await status();
      if (!s.git) throw new HttpError(400, 'Git 2.38 or newer is needed.');
      if (s.foreign) throw new HttpError(400, 'Your ideas folder is already a Git repo that Gamify did not create.');
      if (s.connected) throw new HttpError(400, 'Already connected. Disconnect first.');
      await checkPrivate(url);
      if (!fs.existsSync(gitDir)) await run(['init', '-q', '-b', 'main', root]);
      for (const [k, v] of Object.entries({ 'gamify.managed': 'true', 'user.name': name, 'user.email': email, 'core.autocrlf': 'false', 'core.longpaths': 'true', 'core.symlinks': 'false' })) await git(['config', '--local', k, v]);
      fs.mkdirSync(path.join(gitDir, 'info'), { recursive: true });
      fs.writeFileSync(path.join(gitDir, 'info', 'exclude'), '/.trash/\n*.tmp\n');
      await git(['remote', 'add', 'origin', url]);
      try { await fetchRemote(); await checkContents(); }
      catch (e) { await git(['remote', 'remove', 'origin']); throw e; }
      return syncNow();
    }),
    sync: exclusive(async options => {
      const s = await status();
      if (!s.connected) throw new HttpError(400, 'Connect a GitHub repo first.');
      await checkPrivate(s.url);
      return syncNow(options);
    }),
    disconnect: exclusive(async () => {
      if (!(await status()).connected) return;
      await git(['remote', 'remove', 'origin']);
      await git(['config', '--local', '--unset-all', 'gamify.lastsync'], { ok: [0, 5] });
    }),
  };
}
