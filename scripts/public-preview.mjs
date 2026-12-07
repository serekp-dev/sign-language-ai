import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { environment, npmCommand, pythonPath, root, run, start, stop, waitForHttp } from './lib.mjs';

const children = [];
let shuttingDown = false;
async function shutdown(code = 0) {
  if (shuttingDown) return;
  shuttingDown = true;
  await Promise.all(children.map(stop));
  process.exitCode = code;
}
process.on('SIGINT', () => shutdown());
process.on('SIGTERM', () => shutdown());

try {
  const env = environment();
  for (const file of ['models/alphabet_mlp_v8.pth', 'apps/web/public/hand_landmarker.task']) {
    if (!existsSync(join(root, file))) throw new Error('Missing local research asset: ' + file + '. See models/README.md.');
  }
  const port = Number(env.PUBLIC_PREVIEW_PORT || 8030);
  if (!Number.isInteger(port) || port < 1024 || port > 65535) throw new Error('PUBLIC_PREVIEW_PORT must be between 1024 and 65535.');
  await run(...npmCommand(['--prefix', 'apps/web', 'run', 'build']));
  const address = 'http://127.0.0.1:' + port;
  const api = start(pythonPath(), ['-m', 'uvicorn', 'api.call_main:app',
    '--host', '127.0.0.1', '--port', String(port), '--ws-max-size', '262144',
    '--no-access-log', '--log-level', 'warning', '--proxy-headers', '--forwarded-allow-ips', '127.0.0.1'], { env });
  children.push(api);
  await waitForHttp(address + '/health', api);
  const tunnel = start(env.CLOUDFLARED_BIN || 'cloudflared',
    ['tunnel', '--url', address, '--protocol', 'http2', '--no-autoupdate'],
    { env, stdio: ['ignore', 'pipe', 'pipe'] });
  children.push(tunnel);
  let logs = '';
  let published = false;
  const record = chunk => {
    const value = chunk.toString();
    process.stdout.write(value);
    logs = (logs + value).slice(-20000);
    const url = logs.match(/https:\/\/[a-z0-9-]+\.trycloudflare\.com\b/)?.[0];
    if (url && url !== 'https://api.trycloudflare.com' && !published) {
      published = true;
      mkdirSync(join(root, '.cache'), { recursive: true });
      writeFileSync(join(root, '.cache/public-preview.json'), JSON.stringify({
        url, port, api_pid: api.pid, tunnel_pid: tunnel.pid, started_at: new Date().toISOString(),
      }, null, 2) + '\n');
      console.log('\nPublic communication preview: ' + url);
      console.log('This temporary URL works while this command and this computer remain running. Ctrl+C stops both services.\n');
    }
  };
  tunnel.stdout.on('data', record);
  tunnel.stderr.on('data', record);
  const exits = children.map(child => new Promise((resolve, reject) => {
    child.once('exit', code => resolve(code || 0));
    child.once('error', reject);
  }));
  const code = await Promise.race(exits);
  if (!shuttingDown) throw new Error('A public preview service stopped with exit code ' + code + '.');
} catch (error) {
  console.error(error.message);
  await shutdown(1);
}
