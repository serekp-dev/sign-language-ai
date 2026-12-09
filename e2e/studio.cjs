const assert = require('node:assert/strict');
const { accountBase, artifact, launch } = require('./browser.cjs');
const { buildBase } = JSON.parse(process.argv[2]);

(async () => {
  const browser = await launch();
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.addInitScript(() => {
      class TestRecognition {
        start() { window.recognitionFixture = this; queueMicrotask(() => this.onstart()); }
        abort() { this.aborted = true; }
      }
      Object.defineProperty(window, 'SpeechRecognition', { value: TestRecognition });
      window.speechSynthesis.speak = item => {
        window.spokenFixture = { text: item.text, lang: item.lang };
        queueMicrotask(() => { item.onstart(); item.onend(); });
      };
    });
    await page.goto(accountBase + '/?studio=1');
    await page.getByRole('heading', { name: 'Communication workspace' }).waitFor();
    assert(await page.evaluate(() => document.documentElement.scrollWidth === window.innerWidth));
    const microphone = page.getByRole('button', { name: 'Start microphone' });
    await microphone.click();
    await page.getByText('Listening…', { exact: true }).waitFor();
    await page.evaluate(() => {
      const interim = [{ transcript: 'Hello' }];
      interim.isFinal = false;
      window.recognitionFixture.onresult({ resultIndex: 0, results: [interim] });
    });
    await page.getByText('Hello', { exact: true }).waitFor();
    await page.evaluate(() => {
      const final = [{ transcript: 'Hello there' }];
      final.isFinal = true;
      window.recognitionFixture.onresult({ resultIndex: 0, results: [final] });
    });
    assert.equal(await page.getByLabel('Message to share').inputValue(), 'Hello there');
    await page.getByLabel('Message to share').fill('Hello, how are you?');
    await page.getByRole('button', { name: 'Share as text', exact: true }).click();
    const history = page.getByRole('region', { name: 'Conversation history' });
    await history.getByText('Hello, how are you?', { exact: true }).waitFor();
    await page.getByLabel('Reply to review').fill('I am well.');
    await page.getByRole('button', { name: 'Speak reply', exact: true }).click();
    await history.getByText('I am well.', { exact: true }).waitFor();
    assert.deepEqual(await page.evaluate(() => window.spokenFixture), { text: 'I am well.', lang: 'en-IN' });
    assert(await page.evaluate(() => window.recognitionFixture.aborted));
    await page.getByRole('button', { name: 'Repeat speech' }).click();
    assert.equal(await history.getByRole('listitem').count(), 2);
    await page.getByLabel('Theme', { exact: true }).selectOption('dark');
    const capabilities = await (await page.request.get(accountBase + '/v1/studio/capabilities')).json();
    await page.getByRole('button', { name: 'Start camera' }).click();
    await page.waitForFunction(() => document.querySelector('.studio-preview video').srcObject?.active);
    await page.getByText(capabilities.holistic_bundle_present ? /Tracking ready/ : /tracking bundle is unavailable/i).waitFor({ timeout: 25000 });
    await page.evaluate(() => { window.cameraFixture = document.querySelector('.studio-preview video').srcObject; });
    await page.getByRole('button', { name: 'Pause conversation' }).click();
    assert(await page.evaluate(() => window.cameraFixture.getTracks().every(track => track.readyState === 'ended')));
    assert(await microphone.isDisabled());
    await page.getByRole('button', { name: 'Resume conversation' }).click();
    await page.getByRole('button', { name: 'Start microphone' }).click();
    await page.getByText('Listening…', { exact: true }).waitFor();
    await page.getByRole('button', { name: 'Sign to speech', exact: true }).click();
    assert(await page.evaluate(() => window.recognitionFixture.aborted));
    assert(!(await page.getByRole('region', { name: 'Speech to sign' }).isVisible()));
    await page.getByRole('button', { name: 'Clear history' }).click();
    assert.equal(await history.getByRole('listitem').count(), 0);
    await page.getByRole('button', { name: 'Conversation', exact: true }).click();
    await page.screenshot({ path: artifact('studio-mobile.png'), fullPage: true });
    await page.getByText('Research signing avatar', { exact: true }).click();
    await page.getByRole('button', { name: 'Enable research avatar' }).click();
    await page.getByRole('button', { name: 'Send English text to SignPlug' }).click();
    await page.getByText('Research gloss:', { exact: false }).waitFor({ timeout: 50000 });
    await page.getByText(/^Frame \d+ of \d+$/).waitFor({ timeout: 50000 });
    await page.getByRole('button', { name: 'Replay', exact: true }).click();
    await page.getByRole('button', { name: 'Pause conversation' }).click();
    assert(await page.getByRole('button', { name: 'Replay', exact: true }).isDisabled());
    if (capabilities.holistic_bundle_present) {
      await page.goto(buildBase + '/?studio=1', { waitUntil: 'domcontentloaded' });
      await page.getByRole('button', { name: 'Start camera' }).click();
      await page.getByText(/Tracking ready/).waitFor({ timeout: 25000 });
      await page.getByRole('button', { name: 'Stop camera' }).click();
    }
    assert.deepEqual(errors, []);
    console.log('Workspace passed: speech API events, TTS dispatch, camera lifecycle, live signing and replay, pause, dark theme, mobile layout and history.');
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
