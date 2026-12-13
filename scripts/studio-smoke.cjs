// Headless smoke test of the Studio (clicks, keys, sliders, send) without a real browser.
// Needs jsdom, which is not a dependency:  npm i --no-save jsdom
// Usage:
//   node bin/ba.js dev /tmp/jumper-copy --port 5198 &
//   node scripts/studio-smoke.cjs jump-feel|jump-sound|palette|hero-sprite|sandbox
const { JSDOM, VirtualConsole } = require('jsdom');
const base = process.env.BA_URL || 'http://127.0.0.1:5198';
(async () => {
  const html = (await (await fetch(base + '/__ba/')).text()).replace(/<script type="module"[^>]*><\/script>/, '');
  const studio = await (await fetch(base + '/__ba/studio.js')).text();
  const vc = new VirtualConsole();
  const errors = [];
  vc.on('jsdomError', (e) => errors.push(String(e.message || e).slice(0, 300)));
  vc.on('error', (e) => errors.push('console.error ' + e));
  const dom = new JSDOM(html, { url: base + '/__ba/#p=' + process.argv[2], runScripts: 'dangerously', resources: 'usable', pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(w) {
      w.fetch = (u, o) => fetch(new URL(u, base), o);
      w.EventSource = class { constructor() {} addEventListener() {} };
      w.HTMLCanvasElement.prototype.getContext = () => new Proxy({}, { get: (_, k) => (k === 'measureText' ? () => ({ width: 1 }) : () => {}), set: () => true });
      w.HTMLMediaElement.prototype.play = () => Promise.resolve();
      w.HTMLMediaElement.prototype.pause = () => {};
    } });
  const w = dom.window;
  // iframes inside get the same stubs
  w.eval(studio);
  await new Promise((r) => setTimeout(r, 2500));
  for (const f of w.document.querySelectorAll('iframe')) {
    const fw = f.contentWindow;
    if (fw) fw.HTMLCanvasElement && (fw.HTMLCanvasElement.prototype.getContext = w.HTMLCanvasElement.prototype.getContext);
  }
  const d = w.document;
  console.log('title:', d.querySelector('#title').textContent);
  console.log('side items:', [...d.querySelectorAll('.item')].map((x) => x.textContent).join(' / '));
  console.log('strip:', d.querySelector('#strip')?.textContent);
  console.log('iframes:', [...d.querySelectorAll('iframe')].map((f) => f.src).join(' '));
  console.log('knob rows:', d.querySelectorAll('.knob').length, 'vrows:', d.querySelectorAll('.vrow').length, 'cards:', d.querySelectorAll('.card').length);
  const fw = d.querySelector('iframe')?.contentWindow;
  const get = (k) => fw && fw.ba ? fw.ba.get(k) : 'no-ba';
  if (process.argv[2] === 'jump-feel') {
    console.log('A jump:', get('player.jump'));
    d.querySelectorAll('.vbtn')[2].click();
    await new Promise((r) => setTimeout(r, 100));
    console.log('C jump/gravity:', get('player.jump'), get('world.gravity'));
    // key forwarded from game frame
    // jsdom's postMessage sets no event.source, so relay the runtime's messages the way a browser would.
    fw.parent.postMessage = (m) => w.dispatchEvent(new w.MessageEvent('message', { data: m, source: fw }));
    fw.dispatchEvent(new fw.KeyboardEvent('keydown', { code: 'Digit2' }));
    await new Promise((r) => setTimeout(r, 100));
    console.log('after key 2 active strip:', d.querySelector('.vbtn.on')?.textContent, 'jump', get('player.jump'));
    const range = [...d.querySelectorAll('.knob')].find((k) => k.querySelector('label').title === 'player.jump').querySelector('input[type=range]');
    range.value = '12.5'; range.dispatchEvent(new w.Event('input'));
    await new Promise((r) => setTimeout(r, 100));
    console.log('tweaked B jump:', get('player.jump'));
    fw.ba.track('death'); fw.ba.track('death');
    await new Promise((r) => setTimeout(r, 100));
    d.querySelectorAll('.vrow')[1].querySelectorAll('.stars button')[3].click();
    d.querySelectorAll('.vrow')[1].querySelector('.pick').click();
    const ta = d.querySelectorAll('.vrow')[1].querySelector('textarea'); ta.value = 'nice arc'; ta.dispatchEvent(new w.Event('input'));
    console.log('counters:', d.querySelectorAll('[data-counters]')[1].textContent);
    [...d.querySelectorAll('.btn.primary')].find((b) => b.textContent.includes('Send')).click();
    await new Promise((r) => setTimeout(r, 400));
    console.log('toast:', d.querySelector('#toast').textContent);
  }
  if (process.argv[2] === 'jump-sound') {
    d.querySelectorAll('.card')[2].click();
    await new Promise((r) => setTimeout(r, 100));
    console.log('sfx in game:', get('sfx.jump'), 'audio els:', d.querySelectorAll('.card audio').length);
  }
  if (process.argv[2] === 'sandbox') {
    const range = [...d.querySelectorAll('.knob')].find((k) => k.querySelector('label').title === 'world.gravity').querySelector('input[type=range]');
    range.value = '0.45'; range.dispatchEvent(new w.Event('input'));
    await new Promise((r) => setTimeout(r, 50));
    console.log('sandbox gravity in game:', get('world.gravity'));
    const ta = d.querySelector('textarea.note'); ta.value = 'lighter'; ta.dispatchEvent(new w.Event('input'));
    [...d.querySelectorAll('.btn')].find((b) => b.textContent === 'Send to agent').click();
    await new Promise((r) => setTimeout(r, 300));
    console.log('toast:', d.querySelector('#toast').textContent);
    [...d.querySelectorAll('.btn')].find((b) => b.textContent === 'Save tuning').click();
    await new Promise((r) => setTimeout(r, 300));
    console.log('toast:', d.querySelector('#toast').textContent);
  }
  if (process.argv[2] === 'palette') console.log('grid frames:', d.querySelectorAll('.frame').length, [...d.querySelectorAll('.frame .label')].map(x=>x.textContent).join(', '));
  if (process.argv[2] === 'hero-sprite') console.log('blind names:', [...d.querySelectorAll('.card h4')].map(x=>x.textContent).join(', '));
  console.log('errors:', errors.filter(e => !/getContext|setTransform|fetch is not defined/.test(e)).slice(0, 8));
  w.close();
  process.exit(0);
})();
