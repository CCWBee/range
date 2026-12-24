// The stop screens in both built pages, driven with real clicks, taps and keys: pause and resume,
// a lost aircraft, a finished landing, their buttons, the R key and the pointer lock handed back.
//   node tools/qa_stop_screens.mjs     (needs dist/; browser job)
import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
// The design library's browser tools: beside this tree, or at JFD_DESIGN_QA on a runner.
const { launch, sleep } = await import(process.env.JFD_DESIGN_QA
  ? new URL('cdp.mjs', pathToFileURL(process.env.JFD_DESIGN_QA + '/')).href
  : '../../design/tools/qa/cdp.mjs');

async function journey(tier, size) {
  const mobile = tier === 'mobile';
  const chrome = await launch({ ...size, gpu: true, timeout: 120000 });
  try {
    const page = await chrome.page(mobile ? { ...size, mobile: true, dsf: 2 } : size);
    const send = (method, params) => chrome.send(method, params, page.sessionId);
    if (mobile) await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
    // A runner with a touch screen would otherwise give the desktop page the phone's layer.
    await page.goto(new URL(`../dist/${mobile ? 'mobile.html?touch=1' : 'index.html?touch=0'}`, import.meta.url).href, { timeout: 180000 });

    // The page draws slowly here, so every step waits for what it expects rather than for a time.
    const until = async (expression, what) => {
      for (let i = 0; i < 600; i++) { if (await page.eval(expression)) return; await sleep(200); }
      assert.fail(`${tier}: ${what} (status "${await page.eval("document.getElementById('status').textContent")}")`);
    };
    const frames = () => page.eval('new Promise((r)=>requestAnimationFrame(()=>requestAnimationFrame(()=>requestAnimationFrame(r))))');
    const at = async (x, y) => {
      if (mobile) {
        await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
        await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      } else for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased']) {
        await send('Input.dispatchMouseEvent', { type, x, y, button: type === 'mouseMoved' ? 'none' : 'left', clickCount: 1 });
      }
    };
    const press = async (id) => {
      await until(`!!document.getElementById('${id}')?.getClientRects().length`, `no #${id} to press`);
      const box = await page.eval(`(()=>{const b=document.getElementById('${id}').getBoundingClientRect();return {x:b.left+b.width/2,y:b.top+b.height/2};})()`);
      await at(box.x, box.y);
    };
    const key = async (name, code, windowsVirtualKeyCode, text) => {
      await send('Input.dispatchKeyEvent', { type: 'keyDown', key: name, code, windowsVirtualKeyCode, ...(text ? { text } : {}) });
      await send('Input.dispatchKeyEvent', { type: 'keyUp', key: name, code, windowsVirtualKeyCode });
    };
    const title = "document.getElementById('status').textContent";
    const hidden = `getComputedStyle(document.getElementById('${mobile ? 'pauseTouch' : 'pauseButton'}')).visibility==='hidden'`;
    const flying = `!range.paused && !range.flight.crashed && ${title}==='' && !range.input.released`
      + (mobile ? '' : ' && !!document.pointerLockElement');

    await until("!!window.range && !document.getElementById('start').disabled", 'the page did not load');
    await press('start');
    await until('range.input.running', 'the sortie did not start');
    if (!mobile) { await frames(); if (!await page.eval('!!document.pointerLockElement')) await at(size.width / 2, size.height * 0.8); }
    await until(flying, 'the controls were not taken');

    // Pause and resume.
    if (mobile) await press('pauseTouch'); else await key('p', 'KeyP', 80, 'p');
    await until(`range.paused && ${title}.startsWith('PAUSED') && !!document.getElementById('returnMenu') && ${hidden}`, 'no pause screen');
    if (mobile) {
      assert(!await page.eval("!!document.getElementById('resume')"), 'the phone resumes on a tap, with no RESUME');
      await at(size.width / 2, size.height * 0.8);
    } else {
      assert.equal(await page.eval('document.activeElement?.id'), 'resume', 'RESUME has the focus');
      await sleep(1500);   // a browser refuses a lock asked for too soon after one was given up
      await key('Enter', 'Enter', 13, '\r');
    }
    await until(flying, 'the pause did not end');

    // A lost aircraft gives the cursor back, and FLY AGAIN takes the controls.
    await page.eval("range.flight.crash('gear')");
    await until(`${title}.startsWith('AIRCRAFT LOST') && !!document.getElementById('flyAgain') && ${hidden}`, 'no lost screen');
    if (!mobile) {
      await until('range.input.released && !document.pointerLockElement', 'the cursor was not handed back');
      await at(40, size.height * 0.6);
      await frames();
      assert(await page.eval('range.input.released && !document.pointerLockElement'), 'a click beside the buttons takes no lock');
      await sleep(1500);
    } else assert(!await page.eval("!!document.querySelector('#status kbd')"), 'the phone shows no key');
    await press('flyAgain');
    await until(flying, 'FLY AGAIN did not start a sortie');

    // R does the same from the keyboard.
    if (!mobile) {
      await page.eval("range.flight.crash('water')");
      await until('range.input.released && !document.pointerLockElement', 'the cursor was not handed back again');
      await sleep(1500);
      await key('r', 'KeyR', 82, 'r');
      await until(flying, 'R did not start a sortie');
    }

    // A finished landing, then the menu.
    await page.eval('range.flight.landed=true');
    await until(`${title}.startsWith('LANDED') && !!document.getElementById('flyAgain')`, 'no landed screen');
    await press('returnMenu');
    await until("!range.input.running && !document.getElementById('intro').classList.contains('hidden')", 'CHANGE AIRCRAFT did not return to the menu');

    assert.deepEqual(page.logs.filter((l) => l.startsWith('EXC') || l.startsWith('error')), []);
    console.log(`PASS stop screens, their buttons and the pointer lock ${tier}`);
  } finally { await chrome.close(); }
}

await journey('desktop', { width: 1440, height: 810 });
await journey('mobile', { width: 667, height: 375 });
