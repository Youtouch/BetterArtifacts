// The gallery's front page: what a shared link shows, the showpieces, and nothing loaded from anywhere else.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { cardTags, frontPage, lostPage, SITE } from '../tools/front.mjs';
import { SHORT, SHOW } from '../tools/gallery.mjs';

const root = new URL('../', import.meta.url), at = (p) => new URL(p, root);
const cards = Object.keys(SHORT).map((d) => ({ d, title: `The ${d} "page"`, about: '', files: [], preview: 'preview.webp', share: '', clip: '', kb: 1 }));

test('the showpieces are examples that exist, said in a line each', () => {
  assert.ok(SHOW.length >= 3 && SHOW.length <= 8);
  for (const x of SHOW) {
    assert.ok(existsSync(at(`examples/${x.d}`)), x.d); assert.ok(x.title.length <= 40 && x.line.length <= 120, `${x.d}: too long for its card`);
    if (existsSync(at(`examples/${x.d}/show.mp4`))) assert.ok(readFileSync(at(`examples/${x.d}/show.mp4`)).length < 2.5e6, `${x.d}: show.mp4 is too big for a phone`);
  }
});
test('a link to the page shows a title, a line and a picture of the size LinkedIn asks for', () => {
  const html = frontPage(cards), tag = (p) => new RegExp(`property="${p}" content="([^"]*)"`).exec(html)?.[1];
  for (const p of ['og:title', 'og:description', 'og:url']) assert.ok(tag(p), p);
  assert.equal(tag('og:image'), `${SITE}share.jpg`);
  const b = readFileSync(at('tools/front/share.jpg')); let i = 2; while (![0xc0, 0xc2].includes(b[i + 1])) i += 2 + b.readUInt16BE(i + 2);
  assert.deepEqual([b.readUInt16BE(i + 7), b.readUInt16BE(i + 5)], [1200, 627]);
  assert.match(cardTags({ title: 'x', line: 'x', path: 'examples/a/' }), /apple-touch-icon" href="\.\.\/\.\.\/icon\.png"/); // from the page's own place, so a strict policy lets it in
  assert.match(cardTags({ title: 'A "b" <c>', line: 'x' }), /content="A &quot;b&quot; &lt;c&gt;"/);
});
test('the front page brings everything it needs, and its script parses', () => {
  const html = frontPage(cards);
  for (const [, js] of html.matchAll(/<script>([\s\S]*?)<\/script>/g)) assert.doesNotThrow(() => new Function(js));
  for (const [, src] of html.matchAll(/<(?:img|script|video|source)[^>]+src="([^"]+)"/g)) assert.doesNotMatch(src, /^(https?:)?\/\//);
  assert.equal(html.match(/class="big"/g).length, SHOW.length);
  assert.match(lostPage(), /href="\/BetterArtifacts\/"/);
});
