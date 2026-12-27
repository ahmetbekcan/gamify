import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { createStore } from './store.js';
import { createSync } from './sync.js';
import { createApp } from './app.js';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const port = Number(process.env.PORT) || 4400;
const url = `http://localhost:${port}`;
// Ideas live outside the project, so code and personal notes never mix.
const ideas = path.resolve(process.env.IDEAS_DIR || path.join(os.homedir(), 'Gamify'));
const openBrowser = () => {
  if (!process.argv.includes('--open')) return;
  const [cmd, ...args] = process.platform === 'win32' ? ['explorer.exe', url] : [process.platform === 'darwin' ? 'open' : 'xdg-open', url];
  spawn(cmd, args, { detached: true, stdio: 'ignore' }).on('error', () => {}).unref();
};

const app = createApp(createStore(ideas), createSync(ideas));
if (process.argv.includes('--dev')) {
  const { createServer } = await import('vite');
  const vite = await createServer({ root, server: { middlewareMode: true }, appType: 'spa' });
  app.use(vite.middlewares);
} else {
  app.use(express.static(path.join(root, 'dist')));
}

const server = app.listen(port, '127.0.0.1');
server.on('listening', () => {
  console.log(`Gamify is running at ${url}\nYour ideas are saved in ${ideas}\nKeep this window open while you use the app.`);
  openBrowser();
});
server.on('error', async e => {
  if (e.code !== 'EADDRINUSE') throw e;
  const running = await fetch(`${url}/api/health`).then(r => r.json()).then(j => j.app === 'gamify', () => false);
  if (running) { console.log(`Gamify is already running at ${url}`); openBrowser(); process.exitCode = 0; }
  else { console.error(`Another program is using port ${port}. Set PORT to a different number and try again.`); process.exitCode = 1; }
});
