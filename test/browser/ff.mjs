import { createServer } from 'node:http';
const web = createServer((q, a) => { a.writeHead(200, { 'content-type': 'text/html' }); a.end('<body>x</body>'); }); await new Promise((ok) => web.listen(0, '127.0.0.1', ok));
const browser = await (await import('puppeteer-core')).default.launch({ browser: 'firefox', executablePath: process.env.BROWSER_EXE, headless: true, protocolTimeout: 120000 });
console.log(await browser.version());
const page = await browser.newPage(); await page.goto('http://127.0.0.1:' + web.address().port);
const out = await page.evaluate(async () => {
  const said = [], wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const cv = document.createElement('canvas'); cv.width = 320; cv.height = 180; const g = cv.getContext('2d'), rec = new MediaRecorder(cv.captureStream(30), { mimeType: 'video/webm' }), parts = []; rec.ondataavailable = (e) => parts.push(e.data);
  const over = new Promise((r) => { rec.onstop = r; }); rec.start(); const t0 = performance.now(); let n = 0;
  while (performance.now() - t0 < 2000) { const t = performance.now() - t0; g.fillStyle = 'rgb(' + (t < 700 ? 255 : 0) + ',' + Math.round(t / 2000 * 200) + ',' + (t < 700 ? 0 : 255) + ')'; g.fillRect(0, 0, 320, 180); n++; await wait(33); } rec.stop(); await over;
  const blob = new Blob(parts, { type: 'video/webm' }); said.push('frames ' + n + ' bytes ' + blob.size);
  const c2 = document.createElement('canvas'); c2.width = 320; c2.height = 180; const h = c2.getContext('2d', { willReadFrequently: true });
  for (const inPage of [false]) {
    const x = document.createElement('video'); x.muted = true; x.preload = 'auto'; if (inPage) document.body.append(x);
    const ev = (k) => new Promise((r) => { x['on' + k] = r; setTimeout(() => r(null), 8000); });
    const col = () => { h.clearRect(0, 0, 320, 180); h.drawImage(x, 0, 0); return [...h.getImageData(20, 20, 1, 1).data].slice(0, 3).join(','); };
    const l = ev('loadeddata'); x.src = URL.createObjectURL(blob); await l; said.push('in page ' + inPage + ' duration ' + x.duration + ' first ' + col());
    let e = ev('seeked'); x.currentTime = 1e7; said.push('to the end ' + !!(await e) + ' at ' + x.currentTime + ' duration ' + x.duration + ' ' + col() + ' ranges ' + [...Array(x.seekable.length)].map((_, i) => x.seekable.start(i) + '-' + x.seekable.end(i)));
    const at = []; let on = true; const each = (now, m) => { at.push(m.mediaTime.toFixed(2) + ':' + col()); if (on) x.requestVideoFrameCallback(each); }; x.requestVideoFrameCallback(each);
    x.currentTime = 0; await ev('seeked'); await x.play(); await ev('ended'); on = false; said.push('played ' + at.length + ' frames: ' + at.join(' '));
    for (let t = 0; t < 2; t += 0.1) { e = ev('seeked'); x.currentTime = t; await e; await wait(60); said.push('seek ' + t.toFixed(2) + ' ' + col()); }
    for (const t of []) {
      let v = null; const s0 = performance.now(); x.requestVideoFrameCallback?.((now, m) => { v = [Math.round(performance.now() - s0), m.mediaTime]; });
      e = ev('seeked'); x.currentTime = t; const ok = !!(await e), a = col(), ms = Math.round(performance.now() - s0); await new Promise((r) => requestAnimationFrame(r)); const b = col(); await wait(50); const c = col(); await wait(400); const d = col();
      said.push([t, ok, x.currentTime, ms + 'ms', 'seeked ' + a, 'raf ' + b, '50 ' + c, '450 ' + d, 'callback ' + JSON.stringify(v)].join(' | '));
    }
  }
  return said;
});
console.log(out.join('\n')); await browser.close(); web.close();
