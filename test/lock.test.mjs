// The passphrase lock: the page is really encrypted, and both ways the page decrypts (WebCrypto, and the plain
// JavaScript used where WebCrypto isn't offered) give back the page from the right passphrase and nothing otherwise.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { createHash, createHmac, pbkdf2Sync, createCipheriv, webcrypto } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { lockHtml, RUNTIME } from '../tools/lock.mjs';
import { lockInBrowser, lockedIn, openLocked } from '../tools/lock-page.mjs';

const runtime = () => vm.runInNewContext(RUNTIME, { atob, TextEncoder, TextDecoder, Uint8Array, Uint32Array, crypto: webcrypto, isSecureContext: true, Math, String, Promise });
const page = readFileSync(new URL('../examples/unity-hud/index.html', import.meta.url), 'utf8');

test('the plain JavaScript steps match Node\'s crypto: SHA-256, HMAC, PBKDF2 and AES-256-CTR', () => {
  const R = runtime(), enc = (s) => new Uint8Array(Buffer.from(s));
  for (const s of ['', 'abc', 'x'.repeat(55), 'y'.repeat(56), 'z'.repeat(64), 'w'.repeat(1000)])
    assert.equal(Buffer.from(R.sha256(enc(s))).toString('hex'), createHash('sha256').update(s).digest('hex'), `sha256 of ${s.length} bytes`);
  assert.equal(Buffer.from(R.hmac(enc('key'), enc('The quick brown fox'))).toString('hex'), createHmac('sha256', 'key').update('The quick brown fox').digest('hex'));
  const long = 'k'.repeat(100);
  assert.equal(Buffer.from(R.hmac(enc(long), enc('m'))).toString('hex'), createHmac('sha256', long).update('m').digest('hex'), 'a key longer than a block');
  assert.equal(Buffer.from(R.pbkdf2(enc('pass phrase'), enc('saltsaltsaltsalt'), 1000, 64)).toString('hex'), pbkdf2Sync('pass phrase', 'saltsaltsaltsalt', 1000, 64, 'sha256').toString('hex'));
  const key = Buffer.alloc(32, 7), iv = Buffer.from('00112233445566778899aabbccddeeff', 'hex'), data = Buffer.from('a'.repeat(1000));
  iv[15] = 0xfe; // the counter carries over a byte
  const c = createCipheriv('aes-256-ctr', key, iv);
  const want = Buffer.concat([c.update(data), c.final()]);
  assert.equal(Buffer.from(R.aesCtr(new Uint8Array(key), new Uint8Array(iv), new Uint8Array(data))).toString('hex'), want.toString('hex'));
});

test('lock: a locked page holds none of the page, and opens only with the right passphrase, with WebCrypto and without', async () => {
  const { html, payload } = lockHtml(page, 'correct horse battery staple', { iterations: 2000 });
  assert.doesNotMatch(html, /combat-hud|rk-config|Combat HUD/, 'nothing of the page shows in the locked file');
  assert.match(html, /<title>Locked review page<\/title>/);
  assert.match(html, /type="password"/);
  const R = runtime();
  assert.equal(await R.open(payload, 'correct horse battery staple'), page, 'WebCrypto');
  assert.equal(await R.open(payload, 'correct horse battery staple', true), page, 'plain JavaScript');
  assert.equal(await R.open(payload, 'wrong horse battery staple'), null);
  assert.equal(await R.open(payload, 'wrong horse battery staple', true), null);
  const bent = { ...payload, ct: Buffer.from(Buffer.from(payload.ct, 'base64').map((b, i) => (i === 10 ? b ^ 1 : b))).toString('base64') };
  assert.equal(await R.open(bent, 'correct horse battery staple'), null, 'a changed file does not open');
  assert.throws(() => lockHtml(page, 'short'), /8 characters/);
  assert.ok(payload.iter >= 1000 && lockHtml('<p>x</p>', 'long enough phrase').payload.iter >= 300000, 'the default makes guessing slow');
});

test('lock: the locked page opens in a browser with the passphrase', async () => {
  let JSDOM;
  try { ({ JSDOM } = await import('jsdom')); } catch { return; }
  const { html } = lockHtml('<!DOCTYPE html><html><head><title>Inner</title></head><body><p id="secret">the page</p></body></html>', 'open it up please', { iterations: 2000 });
  const dom = new JSDOM(html, { runScripts: 'dangerously', url: 'https://example.test/', beforeParse(w) { w.crypto.subtle ||= webcrypto.subtle; Object.defineProperty(w, 'isSecureContext', { value: true }); w.TextEncoder ||= TextEncoder; w.TextDecoder ||= TextDecoder; } });
  const w = dom.window, d = w.document;
  d.getElementById('ba-pass').value = 'not it at all';
  d.getElementById('ba-lock').dispatchEvent(new w.Event('submit', { cancelable: true }));
  const t0 = Date.now();
  while (!/doesn't open/.test(d.getElementById('ba-say')?.textContent || '') && Date.now() - t0 < 5000) await new Promise((r) => setTimeout(r, 20));
  assert.match(d.getElementById('ba-say').textContent, /doesn't open/);
  d.getElementById('ba-pass').value = 'open it up please';
  d.getElementById('ba-lock').dispatchEvent(new w.Event('submit', { cancelable: true }));
  while (!w.document.getElementById('secret') && Date.now() - t0 < 10000) await new Promise((r) => setTimeout(r, 20));
  assert.equal(w.document.getElementById('secret')?.textContent, 'the page');
  w.close();
});

test('lock: the page maker locks in the browser with the same steps, with WebCrypto and without', async () => {
  for (const plain of [false, true]) {
    const html = await lockInBrowser(page, 'lumo-keta-vido-raso', { iterations: 2000, plain }), payload = lockedIn(html);
    assert.doesNotMatch(html, /combat-hud|rk-config|Combat HUD/);
    assert.equal(await runtime().open(payload, 'lumo-keta-vido-raso'), page, 'a page made with the command line opens it the same way');
    assert.equal(await openLocked(payload, 'lumo-keta-vido-raso'), page);
    assert.equal(await openLocked(payload, 'lumo-keta-vido-rasa'), null);
  }
  assert.equal(await openLocked(lockHtml(page, 'made on the command line', { iterations: 2000 }).payload, 'made on the command line'), page);
  assert.equal(lockedIn(page), null);
  await assert.rejects(() => lockInBrowser(page, 'short'), /8 characters/);
});
