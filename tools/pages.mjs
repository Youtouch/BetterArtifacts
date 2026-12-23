#!/usr/bin/env node
// Compare working web pages: two or more mockups or prototypes (.html files, or folders with an index.html), side by side.
// Usage: node tools/pages.mjs now.html idea-a.html idea-b.html --out review [--at computer|phone|both] [--title t] [--question q] [--now]
// Each page is packed into one file with the styles, scripts and pictures beside it, and runs in a sealed frame.
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { spawnSync } from 'node:child_process';
import { packPage, pagePanels } from './web-page.mjs';

const slug = (s) => String(s).toLowerCase().replace(/[^\w]+/g, '-').replace(/^-+|-+$/g, '');
const cap = (s) => s.replace(/^[a-z]/, (c) => c.toUpperCase());
const filesIn = (dir, at = '', out = []) => { for (const e of readdirSync(join(dir, at), { withFileTypes: true })) { if (e.name[0] === '.' || e.name === 'node_modules' || out.length > 5000) continue; const x = at ? `${at}/${e.name}` : e.name; if (e.isDirectory()) filesIn(dir, x, out); else if (e.isFile()) out.push(x); } return out; };
export function readPageFile(p) { // a file, or a folder with an index.html
  const file = statSync(p).isDirectory() ? join(p, 'index.html') : p;
  if (!existsSync(file)) throw new Error(`${p}: no index.html in that folder`);
  if (!/\.html?$/i.test(file)) throw new Error(`${p}: not an .html file`);
  const dir = dirname(resolve(file)), name = basename(file);
  const got = packPage(name, (x) => { const at = join(dir, x); return existsSync(at) && statSync(at).isFile() ? { bytes: readFileSync(at) } : null; }, statSync(p).isDirectory() ? filesIn(dir) : []);
  const said = /<title[^>]*>([^<]*)/i.exec(got.html)?.[1].replace(/\s+/g, ' ').trim() || '';
  return { ...got, title: said, name: /^index\.html?$/i.test(name) ? basename(dir) : name.replace(/\.html?$/i, '') };
}
export function pagesSpec(pages, { id, title, question, at = 'computer', now = false } = {}) {
  const opts = pages.map((p, i) => ({ id: i === 0 && now ? 'today' : 'abcdefghijklmnopqrstuvwxyz'[i - (now ? 1 : 0)], label: cap(p.name.replace(/[-_]+/g, ' ').trim()) || `Page ${i + 1}`, summary: p.title && pages.filter((x) => x.title === p.title).length === 1 ? p.title : `The page ${p.name}`, ...(i ? { tokens: { page: p.file } } : {}) }));
  return {
    format: 'betterartifacts.review/1.3', review: id, round: 1, title: title || 'Which page?', question: question || 'Which one works best, and what would you change?',
    search: `${pages.length} working pages to compare: ${opts.map((o) => o.label).join(', ')}.`, view: pages.length === 2 ? 'side' : 'single',
    ...pagePanels('page', at), css: `.rk-panels{padding:0;gap:${at === 'both' ? 16 : 0}px}.rk-p{border-radius:0}`, tokens: { page: `page =${pages[0].file}` }, options: opts,
  };
}
function main(args) {
  const take = (f) => { const i = args.indexOf(f); return i >= 0 ? args.splice(i, 2)[1] : null; }, flag = (f) => { const i = args.indexOf(f); if (i >= 0) args.splice(i, 1); return i >= 0; };
  const out = take('--out'), at = take('--at') || 'computer', title = take('--title'), question = take('--question'), now = flag('--now');
  const help = flag('--help');
  if (help || !out || args.length < 2 || args.some((a) => a.startsWith('--')) || !['computer', 'phone', 'both'].includes(at)) {
    console[help ? 'log' : 'error'](`usage: node tools/pages.mjs <page.html | folder> <page.html | folder>... --out <folder> [options]
  Working web pages next to each other, with notes that name the element. Each is packed with the styles, scripts and pictures beside it.
  --now                        the first page is what you have today
  --at computer|phone|both     the size they show at (computer unless you say)
  --title "…" --question "…"   what it is called, and what they answer
  It writes <folder>/review.json, with a name and a line for each page to fill in, and <folder>/index.html.`);
    process.exit(help ? 0 : 2);
  }
  const used = new Set(), pages = [];
  try {
    for (const a of args) {
      if (!existsSync(a)) throw new Error(`no file or folder ${a}`);
      const p = readPageFile(a);
      let f = slug(p.name) || 'page'; for (let n = 2; used.has(f); n++) f = `${slug(p.name) || 'page'}-${n}`;
      used.add(f); p.file = `pages/${f}.html`; pages.push(p);
      if (p.missing.length) console.log(`warn: ${a} names files that aren't there: ${p.missing.slice(0, 5).join(', ')}`);
      if (p.left.length) console.log(`warn: ${a} is over 90 MB, so ${p.left.length} files were left out`);
      if (p.remote.length) console.log(`note: ${a} loads parts from ${p.remote.join(', ')}, so people need to be online to see it right`);
      mkdirSync(join(out, 'pages'), { recursive: true }); writeFileSync(join(out, p.file), p.html);
    }
  } catch (e) { console.error('error: ' + e.message); process.exit(1); }
  const file = join(out, 'review.json');
  writeFileSync(file, JSON.stringify(pagesSpec(pages, { id: slug(basename(resolve(out))) || 'pages', title, question, at, now }), null, 1) + '\n');
  const r = spawnSync(process.execPath, [join(dirname(fileURLToPath(import.meta.url)), 'review.mjs'), file, out], { stdio: 'inherit' });
  process.exit(r.status ?? 1);
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main(process.argv.slice(2));
