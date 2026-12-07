const assert = require('node:assert/strict');
const { launch, artifact, accountBase } = require('./browser.cjs');

(async () => {
  const browser = await launch();
  try {
    const page = await browser.newPage();
    const fontRequests = [];
    page.on('response', response => {
      if (response.request().resourceType() === 'font') fontRequests.push(response.url());
    });
    await page.goto(accountBase);
    const result = await page.evaluate(async () => {
      const sample = document.createElement('p');
      sample.lang = 'hi';
      sample.textContent = 'नमस्ते। क्या आप मेरी मदद कर सकते हैं?';
      document.querySelector('main').appendChild(sample);
      const loaded = await document.fonts.load('400 24px "Noto Sans Devanagari Variable"', sample.textContent);
      return { count: loaded.length, loaded: loaded.every(font => font.status === 'loaded'), text: sample.textContent };
    });
    assert(result.count > 0 && result.loaded, 'The bundled Devanagari font must load');
    assert.equal(result.text, 'नमस्ते। क्या आप मेरी मदद कर सकते हैं?');
    assert(fontRequests.length > 0 && fontRequests.every(url => new URL(url).origin === accountBase));
    await page.screenshot({ path: artifact('devanagari.png') });
    console.log('Bundled Devanagari font loaded from the local app and rendered the Hindi sample.');
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
