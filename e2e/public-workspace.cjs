const assert = require('node:assert/strict');
const { launch } = require('./browser.cjs');
const { accountBase } = JSON.parse(process.argv[2]);

(async () => {
  const browser = await launch();
  try {
    const page = await browser.newPage({ permissions: ['camera'], viewport: { width: 390, height: 844 } });
    const origin = new URL(accountBase).origin;
    await page.goto(origin);
    const workspace = page.getByRole('heading', { name: 'Communication workspace' });
    const visit = page.getByText(/^(visit site|visit)$/i).first();
    await workspace.or(visit).first().waitFor();
    if (await visit.isVisible()) await visit.click();
    await workspace.waitFor();
    assert.equal(new URL(page.url()).origin, origin);
    const health = await (await page.request.get(origin + '/health')).json();
    assert.equal(health.workspace, true);
    await page.getByLabel('Message to share').fill('Hello from the public workspace.');
    await page.getByRole('button', { name: 'Share as text', exact: true }).click();
    const history = page.getByRole('region', { name: 'Conversation history' });
    await history.getByText('Hello from the public workspace.').waitFor();
    assert.equal((await page.request.get(origin + '/holistic_landmarker.task')).status(), 404);
    assert.equal((await page.request.get(origin + '/v1/auth/me')).status(), 401);
    assert.equal((await page.request.post(origin + '/v1/auth/demo')).status(), 404);
    await page.getByRole('link', { name: 'Accounts & rooms' }).click();
    await page.getByRole('heading', { name: 'Conversation rooms' }).waitFor();
    await page.getByRole('link', { name: 'Video call', exact: true }).click();
    await page.getByRole('heading', { name: 'Start a video call' }).waitFor();
    assert.equal(new URL(page.url()).origin, origin);
    await page.getByRole('link', { name: 'Workspace', exact: true }).click();
    await workspace.waitFor();

    const entry = /\/assets\/index-[\w-]+\.js$/;
    await page.route(entry, route => route.abort());
    await page.reload();
    await page.getByRole('link', { name: 'reload the page' }).waitFor();
    await page.unroute(entry);
    await page.route(/\/assets\/Studio-[\w-]+\.js$/, route => route.abort());
    await page.reload();
    await page.getByRole('heading', { name: 'Could not load ISL Connect' }).waitFor();
    await page.unrouteAll();
    await page.getByRole('button', { name: 'Reload page' }).click();
    await workspace.waitFor();
    console.log('Public workspace, accounts, and calls loaded. Both startup failures showed a recovery action.');
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error.stack); process.exitCode = 1; });
