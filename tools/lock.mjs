#!/usr/bin/env node
// Locks a review page with a passphrase: the whole page is encrypted (AES-256 in counter mode, with an HMAC-SHA-256
// tag, from a key that PBKDF2-SHA-256 makes from the passphrase), and the file that comes out holds only the
// ciphertext and a small form. The page opens in the browser once the right passphrase is typed. Nothing is sent
// anywhere: it works opened from disk, in a Claude Artifact, on a static host or in a pod, like any review page.
//
//   node tools/lock.mjs <page.html> [out.html] [--passphrase-file f]   (or BA_PASSPHRASE in the environment,
//                                                                     or typed when asked)
//
// What it protects and what it doesn't: someone with the file and not the passphrase sees nothing of the page, but
// can try passphrases offline as fast as their machine allows, so use a long one (four or more random words). Anyone
// who opens it can save what they see, and there is no expiry or taking it back. docs/TRUST.md says the same.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve, basename } from 'node:path';
import { pbkdf2Sync, createCipheriv, createHmac, randomBytes } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { createInterface } from 'node:readline';

export const ITERATIONS = 310000;
const b64 = (b) => Buffer.from(b).toString('base64');

/** The locked page for `html`: { html, payload }. */
export function lockHtml(html, passphrase, { iterations = ITERATIONS, title = 'Locked review page' } = {}) {
  if (!passphrase || String(passphrase).length < 8) throw new Error('the passphrase needs 8 characters or more (four random words is better)');
  const salt = randomBytes(16), iv = randomBytes(16);
  const keys = pbkdf2Sync(String(passphrase).normalize('NFC'), salt, iterations, 64, 'sha256');
  const c = createCipheriv('aes-256-ctr', keys.subarray(0, 32), iv);
  const ct = Buffer.concat([c.update(Buffer.from(html, 'utf8')), c.final()]);
  const tag = createHmac('sha256', keys.subarray(32)).update(Buffer.concat([salt, iv, ct])).digest();
  const payload = { v: 1, kdf: 'PBKDF2-SHA-256', iter: iterations, cipher: 'AES-256-CTR+HMAC-SHA-256', salt: b64(salt), iv: b64(iv), tag: b64(tag), ct: b64(ct) };
  return { html: lockedPage(payload, title), payload };
}

// The decryption that runs in the page. WebCrypto where the browser offers it (a secure context: https, localhost,
// a file); the same steps in plain JavaScript elsewhere (a pod served over plain http on another machine), so the
// page opens wherever it is put. The plain version is checked against Node's crypto in test/lock.test.mjs.
export const RUNTIME = String.raw`(function () {
var K = new Uint32Array([0x428a2f98,0x71374491,0xb5c0fbcf,0xe9b5dba5,0x3956c25b,0x59f111f1,0x923f82a4,0xab1c5ed5,0xd807aa98,0x12835b01,0x243185be,0x550c7dc3,0x72be5d74,0x80deb1fe,0x9bdc06a7,0xc19bf174,0xe49b69c1,0xefbe4786,0x0fc19dc6,0x240ca1cc,0x2de92c6f,0x4a7484aa,0x5cb0a9dc,0x76f988da,0x983e5152,0xa831c66d,0xb00327c8,0xbf597fc7,0xc6e00bf3,0xd5a79147,0x06ca6351,0x14292967,0x27b70a85,0x2e1b2138,0x4d2c6dfc,0x53380d13,0x650a7354,0x766a0abb,0x81c2c92e,0x92722c85,0xa2bfe8a1,0xa81a664b,0xc24b8b70,0xc76c51a3,0xd192e819,0xd6990624,0xf40e3585,0x106aa070,0x19a4c116,0x1e376c08,0x2748774c,0x34b0bcb5,0x391c0cb3,0x4ed8aa4a,0x5b9cca4f,0x682e6ff3,0x748f82ee,0x78a5636f,0x84c87814,0x8cc70208,0x90befffa,0xa4506ceb,0xbef9a3f7,0xc67178f2]);
var IV = [0x6a09e667,0xbb67ae85,0x3c6ef372,0xa54ff53a,0x510e527f,0x9b05688c,0x1f83d9ab,0x5be0cd19];
var w = new Uint32Array(64);
function compress(h, m, off) { // one 64-byte block of m at off into state h
  for (var i = 0; i < 16; i++) w[i] = (m[off + i * 4] << 24) | (m[off + i * 4 + 1] << 16) | (m[off + i * 4 + 2] << 8) | m[off + i * 4 + 3];
  for (i = 16; i < 64; i++) { var a = w[i - 15], b = w[i - 2]; w[i] = ((((a >>> 7) | (a << 25)) ^ ((a >>> 18) | (a << 14)) ^ (a >>> 3)) + w[i - 16] + (((b >>> 17) | (b << 15)) ^ ((b >>> 19) | (b << 13)) ^ (b >>> 10)) + w[i - 7]) | 0; }
  var A = h[0], B = h[1], C = h[2], D = h[3], E = h[4], F = h[5], G = h[6], H = h[7];
  for (i = 0; i < 64; i++) {
    var t1 = (H + (((E >>> 6) | (E << 26)) ^ ((E >>> 11) | (E << 21)) ^ ((E >>> 25) | (E << 7))) + ((E & F) ^ (~E & G)) + K[i] + w[i]) | 0;
    var t2 = ((((A >>> 2) | (A << 30)) ^ ((A >>> 13) | (A << 19)) ^ ((A >>> 22) | (A << 10))) + ((A & B) ^ (A & C) ^ (B & C))) | 0;
    H = G; G = F; F = E; E = (D + t1) | 0; D = C; C = B; B = A; A = (t1 + t2) | 0;
  }
  h[0] = (h[0] + A) | 0; h[1] = (h[1] + B) | 0; h[2] = (h[2] + C) | 0; h[3] = (h[3] + D) | 0; h[4] = (h[4] + E) | 0; h[5] = (h[5] + F) | 0; h[6] = (h[6] + G) | 0; h[7] = (h[7] + H) | 0;
}
function pad(len, total) { var n = ((len + 9 + 63) >> 6) << 6, p = new Uint8Array(n - len); p[0] = 0x80; var bits = total * 8; for (var i = 0; i < 4; i++) p[p.length - 1 - i] = (bits >>> (8 * i)) & 255; p[p.length - 5] = Math.floor(bits / 4294967296) & 255; return p; }
function out(h) { var r = new Uint8Array(32); for (var i = 0; i < 8; i++) { r[i * 4] = h[i] >>> 24; r[i * 4 + 1] = h[i] >>> 16; r[i * 4 + 2] = h[i] >>> 8; r[i * 4 + 3] = h[i]; } return r; }
function sha256(m, h) { // h: a starting state after whole blocks already hashed (HMAC), with doneBytes
  var st = new Uint32Array(h ? h.s : IV), done = h ? h.n : 0, all = new Uint8Array(m.length + pad(m.length, done + m.length).length);
  all.set(m); all.set(pad(m.length, done + m.length), m.length);
  for (var o = 0; o < all.length; o += 64) compress(st, all, o);
  return out(st);
}
function keyStates(key) { // HMAC's inner and outer states after the padded key block
  if (key.length > 64) key = sha256(key);
  var ip = new Uint8Array(64), op = new Uint8Array(64);
  for (var i = 0; i < 64; i++) { ip[i] = (key[i] || 0) ^ 0x36; op[i] = (key[i] || 0) ^ 0x5c; }
  var a = new Uint32Array(IV), b = new Uint32Array(IV); compress(a, ip, 0); compress(b, op, 0);
  return { i: { s: a, n: 64 }, o: { s: b, n: 64 } };
}
function hmac(key, msg, ks) { ks = ks || keyStates(key); return sha256(sha256(msg, ks.i), ks.o); }
function pbkdf2(pass, salt, iter, len) {
  var ks = keyStates(pass), res = new Uint8Array(len), blocks = Math.ceil(len / 32);
  // each iteration hashes 32 bytes from the two keyed states: precompute the padding once
  var inner = new Uint8Array(64), outer = new Uint8Array(64), st = new Uint32Array(8);
  inner.set(pad(32, 96), 32); outer.set(pad(32, 96), 32);
  for (var b = 1; b <= blocks; b++) {
    var s1 = new Uint8Array(salt.length + 4); s1.set(salt); s1[salt.length + 3] = b;
    var u = hmac(null, s1, ks), t = new Uint8Array(u);
    for (var i = 1; i < iter; i++) {
      inner.set(u, 0); st.set(ks.i.s); compress(st, inner, 0);
      var x = out(st); outer.set(x, 0); st.set(ks.o.s); compress(st, outer, 0);
      u = out(st);
      for (var j = 0; j < 32; j++) t[j] ^= u[j];
    }
    res.set(t.subarray(0, Math.min(32, len - (b - 1) * 32)), (b - 1) * 32);
  }
  return res;
}
// AES-256, encryption direction only (counter mode needs no other)
var SB = new Uint8Array(256);
(function () { var p = 1, q = 1; do { p = p ^ ((p << 1) & 255) ^ (p & 128 ? 0x1b : 0); q ^= q << 1; q ^= q << 2; q ^= q << 4; q &= 255; if (q & 128) q ^= 0x09; var x = q ^ ((q << 1) | (q >> 7)) ^ ((q << 2) | (q >> 6)) ^ ((q << 3) | (q >> 5)) ^ ((q << 4) | (q >> 4)); SB[p] = (x ^ 0x63) & 255; } while (p !== 1); SB[0] = 0x63; })();
function expand(key) {
  var rk = new Uint8Array(240), rc = 1; rk.set(key);
  for (var i = 32; i < 240; i += 4) {
    var t = [rk[i - 4], rk[i - 3], rk[i - 2], rk[i - 1]];
    if (i % 32 === 0) { t = [SB[t[1]] ^ rc, SB[t[2]], SB[t[3]], SB[t[0]]]; rc = (rc << 1) ^ (rc & 128 ? 0x11b : 0); }
    else if (i % 32 === 16) t = [SB[t[0]], SB[t[1]], SB[t[2]], SB[t[3]]];
    for (var j = 0; j < 4; j++) rk[i + j] = rk[i - 32 + j] ^ t[j];
  }
  return rk;
}
var xt = function (a) { return ((a << 1) ^ (a & 128 ? 0x1b : 0)) & 255; };
function block(rk, s) {
  for (var i = 0; i < 16; i++) s[i] ^= rk[i];
  for (var r = 1; r < 15; r++) {
    for (i = 0; i < 16; i++) s[i] = SB[s[i]];
    var t = s[1]; s[1] = s[5]; s[5] = s[9]; s[9] = s[13]; s[13] = t; t = s[2]; s[2] = s[10]; s[10] = t; t = s[6]; s[6] = s[14]; s[14] = t; t = s[3]; s[3] = s[15]; s[15] = s[11]; s[11] = s[7]; s[7] = t;
    if (r < 14) for (var c = 0; c < 16; c += 4) { var a0 = s[c], a1 = s[c + 1], a2 = s[c + 2], a3 = s[c + 3], e = a0 ^ a1 ^ a2 ^ a3; s[c] ^= e ^ xt(a0 ^ a1); s[c + 1] ^= e ^ xt(a1 ^ a2); s[c + 2] ^= e ^ xt(a2 ^ a3); s[c + 3] ^= e ^ xt(a3 ^ a0); }
    for (i = 0; i < 16; i++) s[i] ^= rk[r * 16 + i];
  }
}
function aesCtr(key, iv, data) {
  var rk = expand(key), ctr = new Uint8Array(iv), ks = new Uint8Array(16), res = new Uint8Array(data.length);
  for (var o = 0; o < data.length; o += 16) {
    ks.set(ctr); block(rk, ks);
    for (var i = 0; i < 16 && o + i < data.length; i++) res[o + i] = data[o + i] ^ ks[i];
    for (var k = 15; k >= 0; k--) { ctr[k] = (ctr[k] + 1) & 255; if (ctr[k]) break; }
  }
  return res;
}
var unb64 = function (s) { var b = atob(s), r = new Uint8Array(b.length); for (var i = 0; i < b.length; i++) r[i] = b.charCodeAt(i); return r; };
var same = function (a, b) { if (a.length !== b.length) return false; var d = 0; for (var i = 0; i < a.length; i++) d |= a[i] ^ b[i]; return d === 0; };
function join3(a, b, c) { var r = new Uint8Array(a.length + b.length + c.length); r.set(a); r.set(b, a.length); r.set(c, a.length + b.length); return r; }
async function open(P, pass, plain) { // the page's HTML, or null when the passphrase is wrong
  var salt = unb64(P.salt), iv = unb64(P.iv), ct = unb64(P.ct), tag = unb64(P.tag), pw = new TextEncoder().encode(String(pass).normalize('NFC'));
  var sub = !plain && typeof crypto !== 'undefined' && crypto.subtle && (typeof isSecureContext === 'undefined' || isSecureContext) ? crypto.subtle : null;
  var bytes;
  if (sub) {
    var base = await sub.importKey('raw', pw, 'PBKDF2', false, ['deriveBits']);
    var bits = new Uint8Array(await sub.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: salt, iterations: P.iter }, base, 512));
    var mk = await sub.importKey('raw', bits.slice(32), { name: 'HMAC', hash: 'SHA-256' }, false, ['verify']);
    if (!(await sub.verify('HMAC', mk, tag, join3(salt, iv, ct)))) return null;
    var ak = await sub.importKey('raw', bits.slice(0, 32), 'AES-CTR', false, ['decrypt']);
    bytes = new Uint8Array(await sub.decrypt({ name: 'AES-CTR', counter: iv, length: 128 }, ak, ct));
  } else {
    var keys = pbkdf2(pw, salt, P.iter, 64);
    if (!same(hmac(keys.slice(32), join3(salt, iv, ct)), tag)) return null;
    bytes = aesCtr(keys.slice(0, 32), iv, ct);
  }
  return new TextDecoder().decode(bytes);
}
return { sha256: sha256, hmac: hmac, pbkdf2: pbkdf2, aesCtr: aesCtr, open: open };
})()`;

const escHtml = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
function lockedPage(payload, title) {
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="generator" content="BetterArtifacts lock">
<title>${escHtml(title)}</title>
<style>
:root{color-scheme:light dark}body{margin:0;min-height:100vh;display:grid;place-items:center;background:light-dark(#f4f5f7,#101216);color:light-dark(#14171c,#e9ecf1);font:15px/1.5 system-ui,-apple-system,Segoe UI,sans-serif}
form{width:min(380px,calc(100vw - 32px));padding:22px;border:1px solid light-dark(#dde1e7,#2b3039);border-radius:14px;background:light-dark(#fff,#1a1d23);display:grid;gap:12px}
h1{font-size:18px;margin:0}p{margin:0;color:light-dark(#5d6573,#9aa3b2);font-size:13px}input{font:inherit;padding:10px 12px;border-radius:9px;border:1px solid light-dark(#cfd4db,#3a404b);background:transparent;color:inherit}
button{font:inherit;font-weight:600;padding:10px 12px;border-radius:9px;border:0;background:#5b5bf0;color:#fff;cursor:pointer}button:disabled{opacity:.6;cursor:wait}.bad{color:light-dark(#c92a20,#ff7b72)}
</style>
</head>
<body>
<form id="ba-lock" autocomplete="off">
<h1>This review page is locked</h1>
<p>Type the passphrase you were given. It opens here in your browser; nothing is sent anywhere.</p>
<input id="ba-pass" type="password" aria-label="Passphrase" placeholder="Passphrase" required autofocus>
<button id="ba-go">Open</button>
<p id="ba-say" role="status"></p>
</form>
<script type="application/json" id="ba-locked">${JSON.stringify(payload)}</script>
<script>
var BA_LOCK = ${RUNTIME};
document.getElementById('ba-lock').addEventListener('submit', async function (e) {
  e.preventDefault();
  var go = document.getElementById('ba-go'), say = document.getElementById('ba-say'), pass = document.getElementById('ba-pass').value;
  go.disabled = true; say.className = ''; say.textContent = 'Opening…';
  await new Promise(function (r) { setTimeout(r, 30); });
  try {
    var html = await BA_LOCK.open(JSON.parse(document.getElementById('ba-locked').textContent), pass);
    if (html == null) { say.className = 'bad'; say.textContent = "That passphrase doesn't open this page."; go.disabled = false; return; }
    document.open(); document.write(html); document.close();
  } catch (err) { say.className = 'bad'; say.textContent = 'This browser could not open the page: ' + (err && err.message || err); go.disabled = false; }
});
</script>
</body>
</html>
`;
}

async function askPassphrase() {
  if (process.env.BA_PASSPHRASE) return process.env.BA_PASSPHRASE;
  const rl = createInterface({ input: process.stdin, output: process.stderr, terminal: true });
  const ask = (q) => new Promise((r) => rl.question(q, r));
  const a = await ask('Passphrase (four or more random words): ');
  const b = await ask('Again: ');
  rl.close();
  if (a !== b) throw new Error('the two passphrases differ');
  return a;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2), fi = args.indexOf('--passphrase-file');
  const file = fi >= 0 ? args.splice(fi, 2)[1] : null;
  const [src, outArg] = args;
  if (!src) { console.error('usage: node tools/lock.mjs <page.html> [out.html] [--passphrase-file file]  (or BA_PASSPHRASE=...)'); process.exit(2); }
  try {
    const pass = file ? readFileSync(file, 'utf8').replace(/\r?\n$/, '') : await askPassphrase();
    const out = resolve(outArg || src.replace(/\.html?$/i, '') + '.locked.html');
    const { html } = lockHtml(readFileSync(src, 'utf8'), pass);
    mkdirSync(dirname(out), { recursive: true });
    writeFileSync(out, html);
    console.log(`locked ${basename(src)} -> ${out} (${Math.round(html.length / 1024)} KB). Give the passphrase by another way than the file.`);
  } catch (e) { console.error(`error: ${e.message}`); process.exit(1); }
}
