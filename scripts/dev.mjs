import { environment, npmCommand, pythonPath, run, start, stop } from './lib.mjs';

const children = [];
let stopping = false;
async function shutdown(code = 0) {
  if (stopping) return;
  stopping = true;
  await Promise.all(children.map(stop));
  process.exitCode = code;
}
process.on('SIGINT', () => shutdown());
process.on('SIGTERM', () => shutdown());

try {
  const env = environment();
  const accountEnv = {
    ...env, LOCAL_DEMO: env.LOCAL_DEMO || '1', SECURE_COOKIES: env.SECURE_COOKIES || '0',
    APP_ORIGIN: env.APP_ORIGIN || 'http://localhost:5173',
  };
  await run(pythonPath(), ['-m', 'alembic', 'upgrade', 'head'], { env: accountEnv });
  children.push(start(pythonPath(), ['-m', 'uvicorn', 'api.main:app', '--host', '127.0.0.1', '--port', '8000', '--reload', '--reload-dir', 'api'], { env: accountEnv }));
  children.push(start(pythonPath(), ['-m', 'uvicorn', 'api.call_main:app', '--host', '127.0.0.1', '--port', '8020', '--reload', '--reload-dir', 'api', '--ws-max-size', '262144'], { env }));
  children.push(start(...npmCommand(['--prefix', 'apps/web', 'run', 'dev', '--', '--port', '5173']), { env }));
  children.push(start(...npmCommand(['--prefix', 'apps/web', 'run', 'dev', '--', '--mode', 'calls', '--port', '5174']), { env }));
  console.log('Accounts, webcam, and standalone avatar at http://localhost:5173');
  console.log('Two-way communication at http://localhost:5173/?studio=1');
  console.log('Video calls at http://localhost:5174/?call=1');
  for (const child of children) {
    child.once('exit', code => { if (!stopping) shutdown(code || 1); });
    child.once('error', error => { console.error(error.message); shutdown(1); });
  }
} catch (error) {
  console.error(error.message);
  await shutdown(1);
}
