import { ensureLocalEnvironment, run } from './lib.mjs';

try {
  ensureLocalEnvironment();
  await run('docker', ['compose', 'up', '--build']);
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
