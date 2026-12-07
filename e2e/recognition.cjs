const { launch, accountBase } = require('./browser.cjs');
(async () => {
  const browser = await launch();
  try {
    const context = await browser.newContext({ permissions: ['camera'] });
    const page = await context.newPage();
    await page.goto(accountBase + '/?camera=1&recognize=1');
    await page.getByRole('button', { name: 'Start camera' }).click();
    await page.getByText(/Camera live|No webcam|camera could not|Camera access was denied/).waitFor({timeout: 15000});
    const alert = await page.getByRole('alert').textContent({timeout: 1000}).catch(() => '');
    if (alert) throw new Error(alert);
    await page.waitForFunction(() => document.querySelector('video').videoWidth > 0);
    await page.getByText(/Show your hands clearly|Uncertain|Prediction:/).waitFor({timeout: 20000});
    const inference = await page.evaluate(async () => {
      const right = Array.from({ length: 21 }, (_, index) => [
        0.5 + 0.1 * Math.sin(index), 0.5 + 0.1 * Math.cos(index), 0.01 * index,
      ]);
      const response = await fetch('/v1/recognition/alphabet', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ right }),
      });
      if (!response.ok) throw new Error('Recognition model inference failed with status ' + response.status);
      return response.json();
    });
    if (!Number.isFinite(inference.score)) throw new Error('Recognition inference returned an invalid score');
    console.log('Synthetic landmark plumbing check:', JSON.stringify(inference), 'This does not measure recognition accuracy.');
    const camera = await page.locator('video').evaluate(video => {
      window.testCameraTrack = video.srcObject.getVideoTracks()[0];
      return [window.testCameraTrack.label, video.videoWidth, video.videoHeight, video.srcObject.getAudioTracks().length];
    });
    await page.getByRole('button', { name: 'Stop camera' }).click();
    await page.waitForFunction(() => window.testCameraTrack.readyState === 'ended');
    console.log(JSON.stringify(camera), 'Camera track released after Stop.');
  } finally { await browser.close(); }
})().catch(error => { console.error(error.message); process.exitCode = 1; });

