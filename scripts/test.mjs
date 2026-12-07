import { npmCommand, pythonPath, run } from './lib.mjs';

try {
  await run(pythonPath(), ['scripts/validate_vocabulary.py']);
  await run(...npmCommand(['--prefix', 'apps/web', 'run', 'build']));
  await run(pythonPath(), ['-m', 'pytest', '-q', '--tb=short']);
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
