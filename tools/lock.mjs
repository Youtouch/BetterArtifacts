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
import { RUNTIME, lockedPage } from './lock-page.mjs';

export { RUNTIME };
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
