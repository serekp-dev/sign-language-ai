import { existsSync, mkdirSync, mkdtempSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { environment, npmCommand, pythonPath, root, run, start, stop, waitForHttp } from './lib.mjs';

const cache = join(root, '.cache');
const workspace = process.argv.includes('--workspace');
const port = Number(process.env.SHARE_CALL_PORT || '8031');
const local = 'http://127.0.0.1:' + port;
const marker = join(cache, 'public-call-origin');
let backend;
let tunnel;
let published = '';
let stopping = false;

async function cleanup() {
  if (stopping) return;
  stopping = true;
  if (published && existsSync(marker) && readFileSync(marker, 'utf8').trim() === published) unlinkSync(marker);
  await Promise.all([stop(tunnel), stop(backend)]);
}

process.on('SIGINT', () => cleanup().then(() => process.exit(130)));
process.on('SIGTERM', () => cleanup().then(() => process.exit(143)));

function tunnelOrigin(child, pattern, provider) {
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error('The HTTPS tunnel did not start in time.')), 35000);
    let output = '';
    for (const stream of [child.stdout, child.stderr]) {
      stream.on('data', chunk => {
        output = (output + chunk.toString()).slice(-8192);
        const url = output.match(pattern);
        if (url) { clearTimeout(timeout); resolve(url[0]); }
      });
    }
    child.once('error', error => { clearTimeout(timeout); reject(error); });
    child.once('exit', code => {
      clearTimeout(timeout);
      reject(new Error(provider + ' exited before publishing an HTTPS address (status ' + code + '). '
        + output.trim().slice(-900)));
    });
  });
}

try {
  if (!Number.isInteger(port) || port < 1024 || port > 65535) throw new Error('Choose a valid SHARE_CALL_PORT.');
  mkdirSync(cache, { recursive: true });
  const build = mkdtempSync(join(cache, workspace ? 'project-web-' : 'call-web-'));
  const mode = workspace ? 'project-public' : 'calls-public';
  await run(...npmCommand(['--prefix', 'apps/web', 'run', 'build', '--', '--mode', mode, '--outDir', build]));
  const env = environment();
  const backendEnv = { ...env, CALL_WEB_BUILD: build, CALL_PUBLIC_ORIGIN: '', PUBLIC_WORKSPACE: workspace ? '1' : '0' };
  if (workspace) {
    Object.assign(backendEnv, {
      DATABASE_URL: 'sqlite:///' + join(cache, 'shared-project.db').replaceAll('\\', '/'),
      LOCAL_DEMO: '0', SECURE_COOKIES: '1', STUDIO_SEQUENCE_MODEL: '',
    });
    delete backendEnv.APP_ORIGIN;
    await run(pythonPath(), ['-m', 'alembic', 'upgrade', 'head'], { env: backendEnv });
  }
  backend = start(pythonPath(), ['-m', 'uvicorn', 'api.call_main:app', '--host', '127.0.0.1', '--port',
    String(port), '--ws-max-size', '262144', '--no-access-log'], {
    env: backendEnv,
  });
  await waitForHttp(local + '/health', backend, 15000);
  const provider = env.SHARE_CALL_PROVIDER || 'cloudflared';
  if (!['cloudflared', 'ngrok'].includes(provider)) {
    throw new Error('Set SHARE_CALL_PROVIDER to cloudflared or ngrok.');
  }
  const useNgrok = provider === 'ngrok';
  const args = useNgrok ? ['http', local, '--log', 'stdout', '--log-format', 'json']
    : ['tunnel', '--no-autoupdate', '--url', local];
  const executable = useNgrok ? (env.NGROK_BIN || 'ngrok') : (env.CLOUDFLARED_BIN || 'cloudflared');
  tunnel = start(executable, args, {
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  const pattern = useNgrok ? /https:\/\/[a-z0-9-]+\.(?:ngrok-free\.(?:app|dev)|ngrok\.(?:app|dev|io))/
    : /https:\/\/[a-z0-9-]+\.trycloudflare\.com/;
  const candidate = await tunnelOrigin(tunnel, pattern, provider);
  await waitForHttp(candidate + '/health', tunnel, 45000);
  if (backend.exitCode !== null || tunnel.exitCode !== null) throw new Error('The call service closed during setup.');
  published = candidate;
  writeFileSync(marker, published + '\n', 'ascii');
  console.log('Public call page: ' + published + '/?call=1');
  if (workspace) console.log('Public workspace: ' + published + '/');
  console.log('Open the public call page before starting the call. Keep this process running while sharing.');
  await Promise.race([backend, tunnel].map(child => new Promise(resolve => child.once('exit', resolve))));
  if (!stopping) throw new Error('The public call service stopped.');
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
} finally {
  await cleanup();
}
