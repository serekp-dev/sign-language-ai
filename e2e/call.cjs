const { launch, artifact, callBase } = require('./browser.cjs');
const assert = require('node:assert/strict');

(async () => {
  const base = callBase;
  const browser = await launch();
  const errors=[];
  try {
    const headers = process.env.E2E_PUBLIC_NGROK === '1' ? { 'ngrok-skip-browser-warning': 'e2e' } : {};
    const firstContext = await browser.newContext({permissions:['camera','microphone','clipboard-read','clipboard-write'],extraHTTPHeaders:headers,viewport:{width:1440,height:1100}});
    const secondContext = await browser.newContext({permissions:['camera','microphone'],extraHTTPHeaders:headers,viewport:{width:1100,height:1000}});
    const host = await firstContext.newPage();
    const guest = await secondContext.newPage();
    for (const page of [host,guest]) {
      page.on('pageerror', error => errors.push(error.message));
      await page.addInitScript(() => {
        window.testPeers=[];
        window.testStreams=[];
        const Original=window.RTCPeerConnection;
        window.RTCPeerConnection=class extends Original {
          constructor(config){ super(config); window.testPeers.push(this); }
        };
        const capture=navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
        navigator.mediaDevices.getUserMedia=async config=>{
          const stream=await capture(config);
          window.testStreams.push(stream);
          return stream;
        };
      });
    }
    await host.goto(base);
    await host.getByRole('link', { name: 'ISL Connect' }).waitFor();
    await host.getByRole('button',{name:'Start call',exact:true}).click();
    const invite=host.getByLabel('Share this invitation');
    await invite.waitFor({timeout:30000});
    const guestLink = await invite.inputValue();
    const guestUrl = new URL(guestLink);
    assert.equal(guestUrl.origin, new URL(base).origin);
    assert.match(guestUrl.pathname, /^\/join\/[A-Za-z0-9_-]{32}$/);
    assert.equal(guestUrl.search, '');
    await host.getByRole('button', { name: 'Copy invitation' }).click();
    await host.getByRole('button', { name: 'Invitation copied' }).waitFor();
    await guest.goto(guestLink);
    await guest.getByRole('heading', { name: 'You’re invited to a video call' }).waitFor();
    assert.equal(await guest.evaluate(() => window.testStreams.length), 0);
    await guest.getByRole('button',{name:'Join call',exact:true}).click();
    await Promise.all([host,guest].map(page=>page.getByText('Connected',{exact:true}).waitFor({timeout:30000})));
    await Promise.all([host,guest].map(page=>page.waitForFunction(()=>
      document.querySelector('.remote-participant video').videoWidth>0)));
    console.log('Two isolated browser sessions connected with received camera video.');
    await host.getByRole('button',{name:'Mute microphone',exact:true}).click();
    assert.equal(await host.evaluate(()=>window.testPeers.at(-1).getSenders().find(s=>s.track?.kind==='audio').track.enabled),false);
    await host.getByRole('button',{name:'Unmute microphone',exact:true}).click();
    await host.getByRole('button',{name:'Turn camera off',exact:true}).click();
    assert.equal(await host.evaluate(()=>window.testPeers.at(-1).getSenders().find(s=>s.track?.kind==='video').track.enabled),false);
    await host.getByRole('button',{name:'Turn camera on',exact:true}).click();
    if (process.env.E2E_PUBLIC_NGROK !== '1') {
      await Promise.all([host,guest].map(page=>page.getByRole('button',{name:'Show avatar',exact:true}).click()));
      await host.getByLabel('Message to sign').fill('He wants to eat now.');
      await host.getByRole('button',{name:'Send and sign',exact:true}).click({timeout:60000});
      await Promise.all([host,guest].map(page=>page.waitForFunction(()=>document.querySelector('progress')?.value>0,{},{timeout:45000})));
      for (const page of [host, guest]) {
        assert((await page.locator('.call-captions').textContent()).includes('He wants to eat now.'));
      }
      console.log('Both screens received the caption and animated signing sequence.');
    }
    await host.screenshot({path:artifact('video-call.png'),fullPage:true});
    const stats=await Promise.all([host,guest].map(page=>page.evaluate(async()=>{
      const values=[...await window.testPeers.at(-1).getStats()].map(([,value])=>value);
      return values.filter(value=>value.type==='inbound-rtp').map(value=>({
        kind:value.kind,packetsReceived:value.packetsReceived,framesDecoded:value.framesDecoded,
      }));
    })));
    console.log('Received media statistics:',JSON.stringify(stats));
    assert(stats.every(values=>values.some(value=>value.kind==='audio' && value.packetsReceived>0)));
    assert(stats.every(values=>values.some(value=>value.kind==='video' && value.framesDecoded>0)));
    await host.getByRole('button',{name:'Reconnect',exact:true}).click();
    await host.waitForFunction(()=>window.testPeers.length>1 && window.testPeers.at(-1).connectionState==='connected',{},{timeout:30000});
    await guest.waitForFunction(()=>window.testPeers.length>1 && window.testPeers.at(-1).connectionState==='connected',{},{timeout:30000});
    console.log('Signalling reconnection recovered the two video streams.');
    await guest.setViewportSize({width:390,height:844});
    await guest.waitForTimeout(100);
    assert(await guest.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    assert((await guest.locator('.call-stage').boundingBox()).height >= 400);
    const outsider=await browser.newPage({extraHTTPHeaders:headers});
    await outsider.goto(await invite.inputValue());
    await outsider.getByRole('button',{name:'Join call',exact:true}).click();
    await outsider.getByText('This call already has two participants',{exact:true}).waitFor();
    await outsider.close();
    await host.getByRole('button',{name:'End call',exact:true}).click();
    await guest.getByRole('button',{name:'Start call',exact:true}).waitFor();
    for (const page of [host,guest]) assert(await page.evaluate(()=>window.testStreams.every(s=>s.getTracks().every(t=>t.readyState==='ended'))));
    await host.getByRole('button', { name: 'Start without devices' }).click();
    await invite.waitFor();
    await guest.goto(await invite.inputValue());
    await guest.getByRole('button',{name:'Join call',exact:true}).click();
    await host.waitForFunction(() => document.querySelector('.remote-participant video').videoWidth > 0);
    assert(await host.getByRole('button', { name: 'Unmute microphone' }).isDisabled());
    assert(await host.getByRole('button', { name: 'Turn camera on' }).isDisabled());
    await host.getByRole('button', { name: 'End call', exact: true }).click();
    await guest.getByRole('button', { name: 'Start call', exact: true }).waitFor();
    assert.deepEqual(errors,[]);
    console.log('Capacity, mobile layout, end-call cleanup and browser errors checked.');
  } finally {await browser.close();}
})().catch(error=>{console.error(error.stack);process.exitCode=1});
