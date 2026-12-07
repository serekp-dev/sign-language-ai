const { launch, accountBase } = require('./browser.cjs');
const assert = require('node:assert/strict');

(async () => {
  const browser = await launch();
  try {
    const host = await browser.newPage();
    const guest = await browser.newPage({ viewport: { width: 390, height: 844 } });
    const url = accountBase + '/?demo=1';
    await host.goto(url);
    await host.getByRole('button', {name: 'Create room'}).waitFor();
    await host.getByRole('button', {name: 'Create room'}).click();
    const invite = host.getByLabel('Invitation link', {exact: true});
    await invite.waitFor();
    await guest.goto(await invite.inputValue());
    await guest.getByRole('button', {name: 'Join room'}).waitFor();
    await guest.getByRole('button', {name: 'Join room'}).click();
    await guest.getByText('2 of 2 participants admitted').waitFor();
    await host.getByText('2 of 2 participants admitted').waitFor();
    assert(await guest.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await guest.getByRole('button', {name: 'Sign out'}).click();
    await guest.getByRole('heading', {name: 'Sign in'}).waitFor();
    console.log('Browser smoke passed: automatic demo access, invite join, host refresh, mobile width, sign-out.');
  } finally {
    await browser.close();
  }
})().catch((error) => { console.error(error); process.exitCode = 1; });

