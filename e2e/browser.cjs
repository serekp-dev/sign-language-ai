const { chromium } = require('playwright');
const { mkdirSync } = require('node:fs');
const { join } = require('node:path');

const configuration = JSON.parse(process.argv[2] || '{}');
if (!configuration.accountBase || !configuration.callBase || !configuration.artifacts) {
  throw new Error('Run browser checks with npm run test:e2e. See README.md.');
}

async function launch() {
  return chromium.launch({
    ...(configuration.channel ? { channel: configuration.channel } : {}),
    headless: !configuration.headed,
    args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', '--enable-unsafe-swiftshader'],
  });
}

function artifact(name) {
  mkdirSync(configuration.artifacts, { recursive: true });
  return join(configuration.artifacts, name);
}

module.exports = { launch, artifact, accountBase: configuration.accountBase, callBase: configuration.callBase };
