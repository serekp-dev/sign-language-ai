const { launch, accountBase } = require('./browser.cjs');
(async () => {
  const browser = await launch();
  try {
    const context = await browser.newContext({ permissions: ['camera'] });
    const page = await context.newPage();
    await page.goto(accountBase + '/?camera=1');
    await page.getByRole('button', { name: 'Start camera' }).click();
    await page.getByText(/Camera live|No webcam|camera could not|Camera access was denied/).waitFor({timeout: 15000});
    const alert = await page.getByRole('alert').textContent({timeout: 1000}).catch(() => '');
    if (alert) throw new Error(alert);
    await page.waitForFunction(() => document.querySelector('video').videoWidth > 0);
    const camera = await page.locator('video').evaluate(video => {
      window.testCameraTrack = video.srcObject.getVideoTracks()[0];
      return [window.testCameraTrack.label, video.videoWidth, video.videoHeight, video.srcObject.getAudioTracks().length];
    });
    await page.getByRole('button', { name: 'Stop camera' }).click();
    await page.waitForFunction(() => window.testCameraTrack.readyState === 'ended');
    console.log(JSON.stringify(camera), 'Camera track released after Stop.');
  } finally { await browser.close(); }
})().catch(error => { console.error(error.message); process.exitCode = 1; });
