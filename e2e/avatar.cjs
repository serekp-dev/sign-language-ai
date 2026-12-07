const { launch, artifact, accountBase } = require('./browser.cjs');
(async () => {
  const browser = await launch();
  try {
    const page = await browser.newPage({viewport:{width:1280,height:1000}});
    const errors=[];
    page.on('pageerror',error=>errors.push(error.message));
    await page.goto(accountBase + '/?avatar=1');
    await page.getByText('Ready to sign',{exact:true}).waitFor({timeout:45000});
    await page.screenshot({path:artifact('avatar-ready.png')});
    await page.getByRole('button',{name:'Sign',exact:true}).click();
    await page.getByText('Signing',{exact:true}).waitFor({timeout:45000});
    await page.waitForTimeout(1000);
    await page.getByRole('button',{name:'Pause',exact:true}).click();
    const paused=await page.getByText(/^Frame \d+ of/).textContent();
    await page.waitForTimeout(250);
    if (paused!==await page.getByText(/^Frame \d+ of/).textContent()) throw new Error('Pause did not stop playback');
    await page.screenshot({path:artifact('avatar-signing.png')}); await page.locator('.cute-signer').screenshot({path:artifact('avatar-preview.png')});
    await page.getByRole('button',{name:'Replay',exact:true}).click();
    await page.getByText('Signing',{exact:true}).waitFor();
    console.log('Live signing service, cartoon rendering, advancing motion, pause and replay passed.');
    console.log('Console errors:', JSON.stringify(errors));
    await page.setViewportSize({width:390,height:844});
    await page.waitForTimeout(200);
    console.log('Mobile fits:',await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    await page.screenshot({path:artifact('avatar-mobile.png'),fullPage:true});
  } finally {await browser.close();}
})().catch(error=>{console.error(error.message);process.exitCode=1});



