const { launch, callBase, artifact } = require('./browser.cjs');
const { installSpeechMocks } = require('./speech-fixtures.cjs');
const assert = require('node:assert/strict');
const vocabulary = require('../content/vocabulary.json');

(async () => {
  const browser = await launch();
  try {
    const context = await browser.newContext({ permissions: ['camera', 'microphone'], viewport: { width: 1280, height: 1000 } });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.addInitScript(installSpeechMocks);
    await page.addInitScript(() => {
      window.previewTracks = [];
      const capture = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
      navigator.mediaDevices.getUserMedia = async options => {
        const stream = await capture(options);
        window.previewTracks.push(...stream.getTracks());
        return stream;
      };
    });
    await page.route('**/src/recognizer.js*', route => route.fulfill({
      contentType: 'application/javascript',
      body: 'export async function openRecognizer(video, report, options) { window.trackerStops = 0; report("Prediction: A"); options.onPrediction({prediction:"A",score:0.91}); return () => { window.trackerStops++; }; }',
    }));
    const base = new URL('/', callBase).href;
    await page.goto(base);
    await page.getByRole('heading', { name: 'Choose how you want to communicate.' }).waitFor();
    assert.equal(await page.evaluate(() => window.previewTracks.length), 0);
    await page.screenshot({ path: artifact('communication-home.png'), fullPage: true });
    await page.locator('a[href="/?mode=voice-to-sign"]').click();
    assert(await page.getByRole('button', { name: 'Start preview', exact: true }).isDisabled());
    await page.getByRole('checkbox', { name: /I understand/ }).check();
    await page.getByRole('button', { name: 'Start preview', exact: true }).click();
    await page.getByText('Ready to sign', { exact: true }).waitFor({ timeout: 45000 });
    assert(await page.getByRole('button', { name: 'Start listening', exact: true }).isDisabled());
    assert.equal(await page.evaluate(() => window.speechStarts), 0);
    await page.getByRole('checkbox', { name: /Allow my browser's speech service/ }).check();
    await page.getByRole('button', { name: 'Start listening', exact: true }).click();
    await page.evaluate(() => window.testSpeech.emit('He wants', false));
    await page.getByText(/Listening… He wants/).waitFor();
    await page.evaluate(() => window.testSpeech.emit('He wants to eat now.', true));
    assert.equal(await page.getByLabel('Text to sign', { exact: true }).inputValue(), 'He wants to eat now.');
    await page.getByRole('button', { name: 'Sign', exact: true }).click();
    await page.getByText('Signing', { exact: true }).waitFor({ timeout: 45000 });
    await page.getByLabel('Speech language').selectOption('hi-IN');
    await page.getByRole('button', { name: 'Start listening', exact: true }).click();
    const phrase = vocabulary.entries.find(value => value.meaning_id === 'needs.water');
    await page.evaluate(text => window.testSpeech.emit(text, true), phrase.hindi_label);
    assert.equal(await page.getByLabel('Text to sign', { exact: true }).inputValue(), phrase.english_label);
    await page.getByText(/Matched a draft Hindi phrase/).waitFor();
    await page.getByRole('button', { name: 'Start listening', exact: true }).click();
    await page.evaluate(() => window.testSpeech.emit('आज मौसम बहुत अलग लग रहा है', true));
    assert.equal(await page.getByLabel('Text to sign', { exact: true }).inputValue(), '');
    await page.getByText(/This Hindi phrase has captions only/).waitFor();
    await page.screenshot({ path: artifact('voice-to-sign.png'), fullPage: true });
    console.log('Voice mode: consent, partial/final capture fixtures, live signing, draft Hindi phrase mapping and unsupported Hindi fallback passed.');

    await page.getByLabel('Communication mode', { exact: true }).selectOption('sign-to-voice');
    await page.getByRole('heading', { name: 'Sign to voice.' }).waitFor();
    await page.getByRole('button', { name: 'Start camera', exact: true }).click();
    await page.getByText('Camera live', { exact: true }).waitFor();
    await page.getByRole('checkbox', { name: /Allow hand landmarks/ }).check();
    await page.getByRole('button', { name: 'Start sign suggestions', exact: true }).click();
    await page.getByText('Prediction: A', { exact: true }).waitFor();
    assert.equal(await page.getByLabel('Confirmed message').inputValue(), '');
    assert.equal(await page.evaluate(() => window.spokenTexts.length), 0);
    await page.getByRole('button', { name: 'Add suggestion', exact: true }).click();
    assert.equal(await page.getByLabel('Confirmed message').inputValue(), 'A');
    await page.getByRole('button', { name: 'Confirm and speak', exact: true }).click();
    await page.waitForFunction(() => window.spokenTexts.length === 1);
    assert.equal(await page.evaluate(() => window.spokenTexts[0].text), 'A');
    await page.getByLabel('Confirmed message').fill('HELLO');
    await page.getByLabel('Voice', { exact: true }).selectOption('fixture-remote');
    assert(await page.getByRole('button', { name: 'Confirm and speak', exact: true }).isDisabled());
    await page.getByRole('checkbox', { name: /Allow the remote voice service/ }).check();
    await page.getByRole('button', { name: 'Confirm and speak', exact: true }).click();
    await page.waitForFunction(() => window.spokenTexts.length === 2);
    await page.getByRole('button', { name: 'Stop camera', exact: true }).click();
    assert(await page.evaluate(() => window.previewTracks.every(track => track.readyState === 'ended')));
    assert((await page.evaluate(() => window.trackerStops)) > 0);
    await page.setViewportSize({ width: 390, height: 844 });
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await page.screenshot({ path: artifact('sign-to-voice-mobile.png'), fullPage: true });
    assert.deepEqual(errors, []);
    console.log('Sign mode: camera lifecycle, candidate fixture, no automatic speech, explicit confirmation, remote voice consent and mobile layout passed.');

    const fallback = await context.newPage();
    await fallback.addInitScript(() => {
      window.SpeechRecognition = undefined;
      window.webkitSpeechRecognition = undefined;
      Object.defineProperty(window, 'speechSynthesis', { configurable: true, value: undefined });
      window.SpeechSynthesisUtterance = undefined;
    });
    await fallback.goto(base + '?mode=voice-to-sign');
    await fallback.getByRole('checkbox', { name: /I understand/ }).check();
    await fallback.getByRole('button', { name: 'Start preview', exact: true }).click();
    await fallback.getByText('Ready to sign', { exact: true }).waitFor({ timeout: 45000 });
    await fallback.getByText('Live speech input is unavailable in this browser. You can still type your message.').waitFor();
    assert(await fallback.getByRole('button', { name: 'Start listening', exact: true }).isDisabled());
    await fallback.getByLabel('Text to sign', { exact: true }).fill('Hello');
    assert(await fallback.getByRole('button', { name: 'Sign', exact: true }).isEnabled());
    await fallback.getByLabel('Communication mode', { exact: true }).selectOption('sign-to-voice');
    await fallback.getByLabel('Confirmed message').fill('HELLO');
    await fallback.getByText('Read-aloud is unavailable in this browser. Use the confirmed text.').waitFor();
    assert(await fallback.getByRole('button', { name: 'Confirm and speak', exact: true }).isDisabled());
    assert.equal(await fallback.getByLabel('Confirmed message').inputValue(), 'HELLO');
    await fallback.close();
    console.log('Unsupported browser speech APIs: clear fallback, manual signing input and preserved confirmed text passed.');
    console.log('Speech/model fixtures verify UI behavior; real microphone speech and sign accuracy are not measured by this check.');
  } finally { await browser.close(); }
})().catch(error => { console.error(error.stack); process.exitCode = 1; });
