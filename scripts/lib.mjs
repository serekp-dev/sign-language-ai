import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { spawn } from 'node:child_process';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseEnv } from 'node:util';

export const root = fileURLToPath(new URL('../', import.meta.url));

export function ensureLocalEnvironment() {
  const path = join(root, '.env');
  if (!existsSync(path)) {
    writeFileSync(path, `POSTGRES_PASSWORD=${randomBytes(24).toString('hex')}\n`, { flag: 'wx', mode: 0o600 });
    console.log('Created a git-ignored .env with a random local PostgreSQL password.');
  }
}

export function environment() {
  const path = join(root, '.env');
  const values = existsSync(path) ? parseEnv(readFileSync(path, 'utf8')) : {};
  for (const [key, value] of Object.entries(values)) {
    if (value.startsWith('<') && value.endsWith('>')) {
      throw new Error(`Replace or remove the placeholder for ${key} in .env. See README.md.`);
    }
  }
  const env = { ...values, ...process.env, PYTHONUTF8: '1' };
  env.TORCH_HOME ||= join(root, '.cache', 'torch');
  return env;
}

export function pythonPath() {
  const path = join(root, '.venv', process.platform === 'win32' ? 'Scripts/python.exe' : 'bin/python');
  if (!existsSync(path)) throw new Error('The project virtual environment is missing. Run npm run setup.');
  return path;
}

export function npmCommand(args) {
  if (!process.env.npm_execpath) throw new Error('Use the npm commands documented in README.md.');
  return [process.execPath, [process.env.npm_execpath, ...args]];
}

export function run(command, args, options = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { cwd: root, env: environment(), stdio: 'inherit', windowsHide: true, ...options });
    child.once('error', reject);
    child.once('exit', (code, signal) => {
      if (code === 0) resolve();
      else reject(new Error(`${command} exited with ${signal || code}`));
    });
  });
}

export function start(command, args, options = {}) {
  const child = spawn(command, args, {
    cwd: root, env: environment(), stdio: 'inherit', windowsHide: true,
    detached: process.platform !== 'win32', ...options,
  });
  child.on('error', error => { child.startupError = error; });
  return child;
}

export async function stop(child) {
  if (!child?.pid || child.exitCode !== null) return;
  if (process.platform === 'win32') {
    await new Promise(resolve => {
      const terminator = spawn('taskkill', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true });
      terminator.once('error', resolve);
      terminator.once('exit', resolve);
    });
  } else {
    try { process.kill(-child.pid, 'SIGTERM'); } catch { return; }
    await new Promise(resolve => {
      const timer = setTimeout(() => {
        try { process.kill(-child.pid, 'SIGKILL'); } catch { /* Already exited. */ }
        resolve();
      }, 3000);
      child.once('exit', () => { clearTimeout(timer); resolve(); });
    });
  }
}

export async function waitForHttp(url, child, timeout = 60000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    if (child.startupError) throw child.startupError;
    if (child.exitCode !== null) throw new Error(`A server exited before ${url} became ready.`);
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(2000) });
      if (response.ok) return;
    } catch { /* The server can still be starting. */ }
    await new Promise(resolve => setTimeout(resolve, 200));
  }
  throw new Error(`Timed out waiting for ${url}. Check the server logs.`);
}

