import { closeSync, mkdirSync, openSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { join } from 'node:path';
import { environment, npmCommand, pythonPath, root, run, start, stop, waitForHttp } from '../scripts/lib.mjs';

async function freePort() {
  const server = createServer();
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  const port = server.address().port;
  await new Promise(resolve => server.close(resolve));
  return port;
}

const available = ['accounts', 'demo', 'camera', 'font', 'avatar', 'call', 'studio', 'recognition'];
const requested = process.argv.slice(2);
const selected = requested.length ? requested : available;
const children = [];
const artifacts = join(root, 'e2e-artifacts', new Date().toISOString().replaceAll(':', '-'));
mkdirSync(artifacts, { recursive: true });
const results = { synthetic_media: true, checks: [], node: process.versions.node };

function service(name, command, args, env) {
  const log = openSync(join(artifacts, name + '.log'), 'w');
  const child = start(command, args, { env, stdio: ['ignore', log, log] });
  closeSync(log);
  children.push(child);
  return child;
}

async function cleanup() {
  await Promise.all(children.map(stop));
}
process.on('SIGINT', () => { cleanup().then(() => process.exit(130)); });
process.on('SIGTERM', () => { cleanup().then(() => process.exit(143)); });

try {
  if (selected.some(name => !available.includes(name))) throw new Error('Choose checks from ' + available.join(', '));
  const env = environment();
  const python = env.E2E_PYTHON || pythonPath();
  const accountPort = await freePort();
  const callPort = await freePort();
  const accountWebPort = await freePort();
  const callWebPort = await freePort();
  const accountBase = `http://localhost:${accountWebPort}`;
  const callBase = `http://localhost:${callWebPort}/?call=1`;
  const testEnv = {
    ...env,
    DATABASE_URL: 'sqlite:///' + join(artifacts, 'accounts.db').replaceAll('\\', '/'),
    APP_ORIGIN: accountBase,
    LOCAL_DEMO: '1', SECURE_COOKIES: '0',
    ICE_SERVERS_JSON: '[]', TURN_URLS_JSON: '', TURN_SHARED_SECRET: '',
    DEV_API_TARGET: `http://127.0.0.1:${accountPort}`,
    DEV_CALL_TARGET: `http://127.0.0.1:${callPort}`,
  };
  await run(python, ['-m', 'alembic', 'upgrade', 'head'], { env: testEnv });
  const accounts = service('accounts-api', python, ['-m', 'uvicorn', 'api.main:app', '--host', '127.0.0.1', '--port', String(accountPort), '--no-access-log'], testEnv);
  const calls = service('calls-api', python, ['-m', 'uvicorn', 'api.call_main:app', '--host', '127.0.0.1', '--port', String(callPort), '--ws-max-size', '262144', '--no-access-log'], testEnv);
  await Promise.all([
    waitForHttp(`http://127.0.0.1:${accountPort}/docs`, accounts),
    waitForHttp(`http://127.0.0.1:${callPort}/health`, calls),
  ]);
  const accountWeb = service('accounts-vite', ...npmCommand(['--prefix', 'apps/web', 'run', 'dev', '--', '--port', String(accountWebPort), '--logLevel', 'warn']), testEnv);
  const callWeb = service('calls-vite', ...npmCommand(['--prefix', 'apps/web', 'run', 'dev', '--', '--mode', 'calls', '--port', String(callWebPort), '--logLevel', 'warn']), testEnv);
  await Promise.all([waitForHttp(accountBase, accountWeb), waitForHttp(callBase, callWeb)]);
  const configuration = {
    accountBase, callBase, artifacts, buildBase: 'http://localhost:' + accountPort,
    channel: env.E2E_BROWSER_CHANNEL || '', headed: env.E2E_HEADED === '1',
  };
  results.browser = configuration.channel || 'Playwright Chromium';
  for (const name of selected) {
    const began = Date.now();
    console.log(`Running ${name} browser check...`);
    try {
      await run(process.execPath, [join(root, 'e2e', name + '.cjs'), JSON.stringify(configuration)], { env: testEnv });
      results.checks.push({ name, status: 'passed', elapsed_ms: Date.now() - began });
    } catch (error) {
      results.checks.push({ name, status: 'failed', elapsed_ms: Date.now() - began, error: error.message });
      throw error;
    }
  }
  console.log(`${selected.length} browser checks passed.`);
} catch (error) {
  results.error = error.message;
  console.error(error.message);
  process.exitCode = 1;
} finally {
  await cleanup();
  writeFileSync(join(artifacts, 'results.json'), JSON.stringify(results, null, 2) + '\n');
  console.log('Browser check results and server logs saved in ' + artifacts);
}
