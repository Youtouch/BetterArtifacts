#!/usr/bin/env node
// Builds a self-contained review page: checks it, inlines the kit, copies local files it uses.
// Usage: node tools/build.mjs path/to/index.html out/dir
// Then open out/dir/index.html, or publish the folder: docs/PIPELINES.md.
import { readFileSync, writeFileSync, mkdirSync, copyFileSync, existsSync } from 'node:fs';
import { dirname, join, resolve, relative, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { check } from './check.mjs';
import { picturesIn } from './review.mjs';
import { generatorTag } from './version.mjs';
import { waiting } from './rounds.mjs';
import { wordsTag } from './words.mjs';
import { wordsFor } from './review.mjs';

const [src, out] = process.argv.slice(2);
if (!src || !out) { console[src === '--help' ? 'log' : 'error']('usage: node tools/build.mjs <page.html> <out folder>\n  For a page written by hand (kit/starter.html): checks it, puts the kit inside and copies the files it uses.'); process.exit(src === '--help' ? 0 : 2); }
if (/\.json$/i.test(src)) { console.error(`error: ${src} is a review.json: node tools/review.mjs ${src} ${out}`); process.exit(2); }
const root = dirname(fileURLToPath(import.meta.url));
let html = readFileSync(src, 'utf8');
const { errors, warns, info } = check(html);
for (const w of warns) console.log('warn: ' + w);
if (errors.length) { for (const e of errors) console.log('error: ' + e); process.exit(1); }

// Keep local pictures in hand-written pages too, including preloads and CSS backgrounds.
const base = dirname(resolve(src));
const image = /(\b(?:src|href)\s*=\s*|url\(\s*)(["'])((?:[\w-]+\/)*[\w.-]+\.(?:png|jpe?g|gif|webp|avif|svg))\2/gi;
const files = new Set(Array.from(html.matchAll(image), m => m[3]));
const { pictures } = picturesIn([...files].filter(f => existsSync(join(base, f))), base);
html = html.replace(image, (all, before, quote, file) => pictures[file] ? before + quote + pictures[file] + quote : all);

const kit = readFileSync(join(root, '../kit/review-kit.js'), 'utf8').replace(/<\/script/gi, '<\\/script');
const lang = (() => { try { return JSON.parse(/id=["']rk-config["'][^>]*>([\s\S]*?)<\/script>/.exec(html)[1]).lang; } catch { return ''; } })(), words = lang ? wordsTag(wordsFor(lang)) : '';
let inlined = false;
html = html.replace(/<script\s+src=["'][^"']*review-kit(?:\.min)?\.js["'][^>]*>\s*<\/script>/i, () => { inlined = true; return `${words}<script>\n${kit}\n</script>`; });
if (inlined && !html.includes('id="rk-wait"')) html = html.replace(/<body[^>]*>/i, (b) => `${b}\n${waiting()}`);
// the page's own scripts beside it go inside too, so the page stays one file
html = html.replace(/<script\s+src=["']([^"':?#]+\.js)["']\s*>\s*<\/script>/gi, (all, rel) => {
  const from = normalize(join(dirname(resolve(src)), rel));
  if (rel.startsWith('/') || rel.includes('review-kit') || !from.startsWith(dirname(resolve(src))) || !existsSync(from)) return all;
  return `<script>\n${readFileSync(from, 'utf8').replace(/<\/script/gi, '<\\/script').replace(/<!--/g, '<\\!--')}\n</script>`;
});
html = generatorTag(html);
if (!inlined) console.log('warn: no <script src=".../review-kit.js"> tag found, nothing inlined');

mkdirSync(out, { recursive: true });
const copied = [];
for (const m of html.matchAll(/\b(?:src|href)=["']([^"'#:?]+)["']/g)) {
  const rel = m[1];
  if (rel.startsWith('/') || rel.includes('review-kit')) continue;
  const from = normalize(join(base, rel));
  if (!from.startsWith(base + sep) || !existsSync(from)) continue;
  const to = join(out, rel);
  mkdirSync(dirname(to), { recursive: true });
  copyFileSync(from, to);
  copied.push(rel);
}
writeFileSync(join(out, 'index.html'), html);
console.log(`built ${relative(process.cwd(), join(out, 'index.html'))} (${Math.round(html.length / 1024)} KB)${copied.length ? ' + ' + copied.join(', ') : ''} | review ${info.review} r${info.round}`);
