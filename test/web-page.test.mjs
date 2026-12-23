// Web pages as options: packing a page with what is beside it, the command that compares some, and the page maker's side.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { beside, packPage } from '../tools/web-page.mjs';
import * as P from '../maker/page.js';
import { lastRoundOf } from '../tools/rounds.mjs';
import { check } from '../tools/check.mjs';

const root = fileURLToPath(new URL('..', import.meta.url)), kit = readFileSync(join(root, 'kit/review-kit.js'), 'utf8');
const site = (files) => (p) => (p in files ? { bytes: new TextEncoder().encode(files[p]) } : null);
const inside = (html, re) => Buffer.from(re.exec(html)[1], 'base64').toString();

test('a page is packed with its styles, scripts and pictures, and says what it could not find', () => {
  const { html, missing, remote } = packPage('site/index.html', site({
    'site/index.html': '<!doctype html><html><head><link rel="stylesheet" href="css/a.css" integrity="sha256-x" crossorigin><link href="https://fonts.example.com/f.css" rel="stylesheet"></head><body style="background:url(bg.svg)"><img src="./pic.png?v=2" srcset="pic.png 1x, big.png 2x" alt=""><script>const s = "<img src=no.png>";</script><script type="module" src="/js/app.js"></script><a href="other.html">x</a><!-- <img src="gone.png"> --></body></html>',
    'site/css/a.css': '@import "b.css"; body { background: url("../bg.svg#top") }', 'site/css/b.css': 'p { color: red }', 'site/bg.svg': '<svg/>', 'site/pic.png': 'P', 'site/js/app.js': 'go()',
  }));
  const css = inside(html, /href="data:text\/css;base64,([^"]+)"/);
  assert.match(css, /@import "data:text\/css;base64,/);
  assert.match(css, /url\("data:image\/svg\+xml;base64,[^"]+#top"\)/);
  assert.ok(!/integrity/.test(html), 'a changed file would not pass its own check');
  assert.match(html, /<head><script type="importmap">[^]*<script type="module">import "rk:\/js\/app\.js";<\/script>/);
  assert.equal(inside(html, /"rk:\/js\/app\.js":"data:text\/javascript;base64,([^"]+)"/), 'go()');
  assert.equal(inside(html, /<img src="data:image\/png;base64,([^"]+)"/), 'P');
  assert.match(html, /const s = "<img src=no\.png>"/, 'nothing inside a script is touched');
  assert.deepEqual(missing, ['site/big.png']);
  assert.deepEqual(remote, ['fonts.example.com']);
  assert.equal(beside('a/b.html', '../c.css'), 'c.css');
  assert.equal(beside('a/b.html', 'https://x.y/z'), null);
});

test('a small web game goes in whole: its modules, and what its scripts load by themselves', () => {
  const files = {
    'game/index.html': '<!doctype html><html><head><script type="importmap">{"imports":{"lib":"./vendor/lib.js","kit/":"./kit/","far":"https://cdn.example.com/x.js"}}</script></head><body><script type="module" src="main.js"></script></body></html>',
    'game/main.js': 'import { a } from "./a.js";\nimport lib from "lib";\nexport * from \'./b.js\';\nconst later = import("./a.js"), at = new URL("w.wasm", import.meta.url);', 'game/a.js': 'import "./b.js"; export const a = 1;', 'game/b.js': 'import { a } from "./a.js"; export const b = 2;',
    'game/vendor/lib.js': 'export default 3', 'game/kit/x.js': 'export default 4', 'game/levels/one.json': '{"w":3}', 'game/w.wasm': 'W', 'game/src/main.ts': 'no', 'game/main.js.map': 'no', 'other/z.png': 'no',
  };
  const r = packPage('game/index.html', site(files), Object.keys(files)), map = JSON.parse(/<script type="importmap">(.*?)<\/script>/.exec(r.html)[1]).imports, rest = JSON.parse(/id="rk-beside">(.*?)<\/script>/.exec(r.html)[1]);
  assert.deepEqual([r.missing, r.remote, r.left], [[], ['cdn.example.com'], []]);
  assert.deepEqual(Object.keys(map).sort(), ['far', 'kit/x.js', 'lib', 'rk:/a.js', 'rk:/b.js', 'rk:/kit/x.js', 'rk:/main.js', 'rk:/vendor/lib.js']);
  const main = Buffer.from(map['rk:/main.js'].split(',')[1], 'base64').toString();
  assert.match(main, /from "rk:\/a\.js"[^]*from "lib"[^]*from 'rk:\/b\.js'[^]*import\("rk:\/a\.js"\)[^]*new URL\("w\.wasm", "https:\/\/beside\.invalid\/main\.js"\)/);
  assert.deepEqual(Object.keys(rest).sort(), ['levels/one.json', 'w.wasm']);
  assert.equal((r.html.match(/type="importmap"/g) || []).length, 1);
  assert.ok(!/rk-beside/.test(packPage('p/index.html', site({ 'p/index.html': '<p>no scripts</p>', 'p/a.png': 'x' }), ['p/a.png']).html), 'a page that runs nothing takes only what it names');
});

test('betterartifacts pages: files or folders in, a review page out that checks', () => {
  const dir = mkdtempSync(join(tmpdir(), 'ba-pages-'));
  mkdirSync(join(dir, 'calm')); writeFileSync(join(dir, 'calm/index.html'), '<title>Calm</title><link rel=stylesheet href=s.css><h1>Hi</h1>'); writeFileSync(join(dir, 'calm/s.css'), 'h1{color:teal}');
  writeFileSync(join(dir, 'loud.html'), '<title>Loud</title><h1>HI</h1>');
  for (const at of ['computer', 'phone', 'both']) {
    execFileSync(process.execPath, [join(root, 'bin/betterartifacts.mjs'), 'pages', join(dir, 'loud.html'), join(dir, 'calm'), '--now', '--at', at, '--out', join(dir, at)]);
    const html = readFileSync(join(dir, at, 'index.html'), 'utf8'), { spec, files } = P.readPage(html);
    assert.deepEqual(spec.options.map((o) => [o.id, o.label, o.summary]), [['today', 'Loud', 'Loud'], ['a', 'Calm', 'Calm']]);
    assert.equal(spec.panels.length, at === 'both' ? 2 : 1);
    assert.match(inside(files['pages/calm.html'], /base64,(.*)$/), /data:text\/css;base64/);
  }
});

test('page maker: web pages as options, at two sizes, and into the next round with the notes on them', () => {
  const url = (s) => `data:text/html;base64,${Buffer.from(s).toString('base64')}`, files = { 'pages/r1-1.html': { type: 'text/html', url: url('<h1>One</h1>') }, 'pages/r1-2.html': { type: 'text/html', url: url('<h1>Two</h1>') } };
  const st = { round: 1, at: 'both', options: [1, 2].map((n) => ({ label: `P${n}`, summary: '', items: [{ kind: 'page', file: `pages/r1-${n}.html` }] })) };
  const html = P.pageHtml(st, files, { kit, generator: 'test' }), page = P.readPage(html);
  assert.deepEqual(check(html).errors, []);
  assert.deepEqual(page.spec.panels.map((p) => [p.part, p.width]), [['computer', 1280], ['phone', 390]]);
  assert.equal(page.spec.question, 'Which page works best, and what would you change?');
  const mark = { n: 1, kind: 'pin', at: [0.5, 0.5], meaning: 'change', label: 'Too small', web: { y: 640, panel: 'computer', selector: 'main > button', text: 'Buy now' } };
  const r = P.startRound(page, [{ review: page.spec.review, round: 1, reviewer: 'Sam', sentAt: '2026-12-23T10:00:00Z', pick: 'b', options: { a: {}, b: { label: 'P2', marks: [mark] } } }]);
  assert.equal(r.st.at, 'both');
  assert.equal(r.st.options[1].items[0].file, 'pages/r1-2.html');
  assert.match(JSON.stringify(lastRoundOf(r.st.last.fb)), /Buy now.*640 px down/);
});

test('page maker: pages dropped loose or as folders come in with what is beside them', async () => {
  const { readPages } = await import('../maker/files.js');
  const file = (path, text) => { const f = new File([text], path.split('/').pop()); if (path.includes('/')) Object.defineProperty(f, 'webkitRelativePath', { value: path }); return f; };
  const css = file('look.css', 'b{}'), a = file('a.html', '<link rel="stylesheet" href="look.css"><h1>A</h1>'), b = file('b.html', '<h1>B</h1>'), loose = await readPages([a, b], [css]);
  const html = await Promise.all(loose.out.map((x) => x.item.blob.text()));
  assert.match(html[0], /href="data:text\/css;base64,[^"]+"><h1>A/);
  assert.equal(html[1], '<h1>B</h1>');
  assert.ok(loose.used.has(css) && !loose.out[0].item.note);
  const twins = await readPages([file('index.html', 'one'), file('index.html', 'two')], []);
  assert.deepEqual(await Promise.all(twins.out.map((x) => x.item.blob.text())), ['one', 'two']);
  const g = await readPages([file('w/calm/index.html', '<script src="m.js"></script>'), file('w/calm/about.html', 'x')], [file('w/calm/m.js', '1'), file('w/calm/l.json', '{}')]);
  assert.deepEqual(g.out.map((x) => x.name), ['calm.html']);
  assert.match(await g.out[0].item.blob.text(), /"l\.json"/);
});
