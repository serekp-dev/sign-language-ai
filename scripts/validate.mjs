import { pythonPath, run } from './lib.mjs';

try {
  await run(pythonPath(), ['scripts/validate_vocabulary.py', ...process.argv.slice(2)]);
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
