import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { ensureLocalEnvironment, environment, npmCommand, pythonPath, root, run } from './lib.mjs';

try {
  if (Number(process.versions.node.split('.')[0]) !== 24) throw new Error('Use Node.js 24.23.0 for this baseline.');
  ensureLocalEnvironment();
  const env = environment();
  const bootstrap = env.PYTHON_BIN || (process.platform === 'win32' ? 'python' : 'python3');
  await run(bootstrap, ['-c', 'import sys; assert sys.version_info[:2] == (3, 14), "Use Python 3.14 (baseline 3.14.6)"']);
  if (!existsSync(join(root, '.venv'))) await run(bootstrap, ['-m', 'venv', '.venv']);
  const python = pythonPath();
  await run(python, ['-m', 'pip', 'install', 'pip==26.1.2']);
  await run(python, ['-m', 'pip', 'install', '-r', 'requirements-dev.txt']);
  await run(...npmCommand(['ci']));
  await run(...npmCommand(['--prefix', 'apps/web', 'ci']));
  // The existing call server mounts dist at import time, including in dev/tests.
  await run(...npmCommand(['--prefix', 'apps/web', 'run', 'build']));
  await run(process.execPath, [join(root, 'node_modules', 'playwright', 'cli.js'), 'install', 'chromium']);
  console.log('Setup complete. Run npm run dev, npm test, or npm run test:e2e.');
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
