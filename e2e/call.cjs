const { launch, artifact, callBase } = require('./browser.cjs');
const assert = require('node:assert/strict');
const { installSpeechMocks } = require('./speech-fixtures.cjs');

(async () => {
  const base = callBase;
  const browser = await launch();
  const errors=[];
  try {
    const firstContext = await browser.newContext({permissions:['camera','microphone'],viewport:{width:1440,height:1100}});
    const secondContext = await browser.newContext({permissions:['camera','microphone'],viewport:{width:1100,height:1000}});
    const host = await firstContext.newPage();
    const guest = await secondContext.newPage();
    for (const page of [host,guest]) {
      await page.addInitScript(installSpeechMocks);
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
    await host.getByRole('button',{name:'Start call',exact:true}).click();
    const invite=host.getByLabel('Share this invitation');
    await invite.waitFor({timeout:30000});
    await guest.goto(await invite.inputValue());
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
    await host.getByRole('button',{name:'Send and sign',exact:true}).waitFor();
    await host.waitForFunction(()=>!Array.from(document.querySelectorAll('button')).find(b=>b.textContent==='Send and sign').disabled);
    await host.getByRole('button',{name:'Send and sign',exact:true}).click();
    await Promise.all([host,guest].map(page=>page.waitForFunction(()=>document.querySelector('progress')?.value>0,{},{timeout:45000})));
    for (const page of [host, guest]) {
      assert((await page.locator('.call-captions').textContent()).includes('He wants to eat now.'));
    }
    console.log('Both screens received the caption and animated signing sequence.');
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
    await guest.getByRole('checkbox', {name:'Read incoming confirmed replies aloud'}).check();
    await host.getByLabel('Communication mode',{exact:true}).selectOption('sign-to-voice');
    await host.getByLabel('Confirmed message').fill('HELLO');
    await host.getByRole('button',{name:'Confirm, speak and send',exact:true}).click();
    await guest.waitForFunction(()=>window.spokenTexts.some(value=>value.text==='HELLO'));
    assert((await guest.locator('.call-captions').textContent()).includes('HELLO'));
    assert.equal(await guest.evaluate(()=>window.spokenTexts.filter(value=>value.text==='HELLO').length),1);
    console.log('Confirmed sign/text reply reached the other participant and was read aloud once after receiver opt-in (voice fixture).');
    await guest.setViewportSize({width:390,height:844});
    await guest.waitForTimeout(100);
    assert(await guest.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    const outsider=await browser.newPage();
    await outsider.goto(await invite.inputValue());
    await outsider.getByRole('button',{name:'Join call',exact:true}).click();
    await outsider.getByText('This call already has two participants',{exact:true}).waitFor();
    await outsider.close();
    await host.getByRole('button',{name:'End call',exact:true}).click();
    await guest.getByRole('button',{name:'Start call',exact:true}).waitFor();
    for (const page of [host,guest]) assert(await page.evaluate(()=>window.testStreams.every(s=>s.getTracks().every(t=>t.readyState==='ended'))));
    assert.deepEqual(errors,[]);
    console.log('Capacity, mobile layout, end-call cleanup and browser errors checked.');
  } finally {await browser.close();}
})().catch(error=>{console.error(error.stack);process.exitCode=1});
