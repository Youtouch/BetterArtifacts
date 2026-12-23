#!/usr/bin/env node
// A review session: several review pages in one file, gone through one after another, with one send for all of
// them (Kitsu playlists, Flow Production Tracking's review sessions, Frame.io's play queue). A lead opens today's
// pages in one sitting and sends one file back.
//
//   node tools/session.mjs <page.html | review.json>... [--out session.html] [--title "Thursday reviews"]
//
// Every page goes inside the one file, the kit only once, so the session works like any page: opened from disk, as
// a Claude Artifact, on a static host or in a pod, with no server. Each page opens in a frame of its own when its
// turn comes and keeps what the reviewer did while they move between pages. "Send all" saves one session file
// (betterartifacts.session/1.3: each page's feedback document and one digest) and copies the digest to paste.
// `node tools/review.mjs split session.json` writes each page's feedback file back out.
import { readFileSync, writeFileSync, mkdirSync, existsSync, statSync } from 'node:fs';
import { dirname, join, resolve, relative, basename, normalize, extname, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { filesOf, picturesIn, slashed, specToHtml, withModels, withOthers, withRounds } from './review.mjs';
import { generatorTag } from './version.mjs';
import { ran } from './say.mjs';
import { readText } from './text.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const kitText = () => readFileSync(join(root, 'kit/review-kit.js'), 'utf8').replace(/<\/script/gi, '<\\/script');
const json = (v) => JSON.stringify(v).replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
const escHtml = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const MIME = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.mp4': 'video/mp4', '.webm': 'video/webm', '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg', '.wav': 'audio/wav', '.m4a': 'audio/mp4' };
// The session page's own script. String.raw keeps its backslashes as written.
const CLIENT = String.raw`(function () {
  var pages = JSON.parse(document.getElementById('ba-pages').textContent), frames = {}, said = {}, cur = 0, ask = 0, waiting = {};
  var title = __TITLE__;
  var $ = function (id) { return document.getElementById(id); };
  function list() {
    $('ba-list').innerHTML = pages.map(function (p, i) {
      var st = said[p.n] ? 'said' : frames[p.n] ? 'open' : 'new';
      return '<li data-state="' + st + '"><button data-n="' + p.n + '" aria-current="' + (cur === p.n) + '" title="' + esc(p.question || p.title) + '"><i>' + (st === 'said' ? '✓' : p.n) + '</i><b>' + esc(p.title) + '</b><small>' + esc(st === 'said' ? 'You said something here' : st === 'open' ? 'Opened' : p.question || 'Not opened yet') + '</small></button></li>';
    }).join('');
    $('ba-next').disabled = cur >= pages.length;
  }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function open(n) {
    var p = pages[n - 1]; if (!p) return;
    cur = n;
    var main = $('ba-main'), empty = main.querySelector('.empty'); if (empty) empty.remove();
    for (var k in frames) frames[k].hidden = +k !== n;
    if (!frames[n]) {
      var html = JSON.parse($('ba-page-' + n).textContent), kit = $('ba-kit');
      if (kit) html = html.replace('<script data-ba-kit><\/script>', function () { return '<script>\n' + JSON.parse(kit.textContent) + '\n</' + 'script>'; });
      var f = document.createElement('iframe');
      f.title = p.title; f.dataset.n = n; f.setAttribute('allow', 'microphone; display-capture; clipboard-write; fullscreen; gamepad');
      f.srcdoc = html;
      main.appendChild(f); frames[n] = f;
    }
    try { frames[n].focus(); } catch (e) {}
    list();
  }
  // Each page answers with its feedback when asked (the kit does this only inside a session's frame).
  function feedbackOf(n) {
    return new Promise(function (ok) {
      var f = frames[n]; if (!f || !f.contentWindow) return ok(null);
      var id = ++ask; waiting[id] = { ok: ok, from: f.contentWindow };
      f.contentWindow.postMessage({ type: 'ba-session:feedback', id: id }, '*');
      setTimeout(function () { if (waiting[id]) { delete waiting[id]; ok(null); } }, 3000);
    });
  }
  addEventListener('message', function (e) {
    var d = e.data; if (!d || d.type !== 'ba-session:feedback-is' || typeof d.id !== 'number') return;
    var w = waiting[d.id]; if (!w || e.source !== w.from) return; // only the page that was asked can answer
    delete waiting[d.id]; w.ok(d.doc || null);
  });
  function saidSomething(doc) { return !!(doc && (doc.pick || doc.overall || doc.approval || Object.keys(doc.options || {}).length)); }
  setInterval(function () { // which pages have feedback yet, for the list
    Object.keys(frames).forEach(function (n) { feedbackOf(+n).then(function (doc) { var s = saidSomething(doc); if (s !== !!said[n]) { said[n] = s; list(); } }); });
  }, 2500);
  function digestOf(docs, sentAt) {
    var who = (docs.filter(Boolean).map(function (d) { return d.reviewer; }).filter(Boolean)[0]) || '';
    var L = ['SESSION "' + title + '": ' + pages.length + ' pages, ' + docs.filter(Boolean).length + ' reviewed' + (who ? ' (from ' + who + ')' : '')];
    pages.forEach(function (p, i) {
      var d = docs[i];
      L.push('=== ' + p.n + ' of ' + pages.length + ': ' + (d ? '' : p.review + ' r' + p.round + ' "' + p.title + '": not reviewed'));
      if (d) L.push(d.digest || '');
    });
    return L.join('\n');
  }
  $('ba-list').addEventListener('click', function (e) { var b = e.target.closest('button[data-n]'); if (b) open(+b.dataset.n); });
  $('ba-next').addEventListener('click', function () { open(Math.min(pages.length, cur + 1)); });
  addEventListener('keydown', function (e) { if (e.altKey && e.key === 'ArrowRight') { e.preventDefault(); open(Math.min(pages.length, cur + 1)); } if (e.altKey && e.key === 'ArrowLeft') { e.preventDefault(); open(Math.max(1, cur - 1)); } });
  $('ba-send').addEventListener('click', async function () {
    var say = $('ba-say');
    var docs = await Promise.all(pages.map(function (p) { return feedbackOf(p.n); }));
    var sentAt = new Date().toISOString();
    docs = docs.map(function (d) { if (!d) return null; d.status = 'sent'; d.sentAt = sentAt; delete d.state; return d; });
    if (!docs.some(Boolean)) { say.textContent = 'Open a page and say something first: nothing to send yet.'; return; }
    var who = docs.filter(Boolean).map(function (d) { return d.reviewer; }).filter(Boolean)[0];
    var out = { format: 'betterartifacts.session/1.3', title: title, status: 'sent', sentAt: sentAt, pages: docs.filter(Boolean), digest: digestOf(docs, sentAt) };
    if (who) out.reviewer = who;
    var text = JSON.stringify(out, null, 1), name = (title.toLowerCase().replace(/[^\w-]+/g, '-').replace(/^-+|-+$/g, '') || 'review') + (who ? '-' + who.toLowerCase().replace(/[^\p{L}\p{M}\p{N}_-]+/gu, '-') : '') + '.session.json';
    var copied = false;
    try { await navigator.clipboard.writeText(out.digest); copied = true; } catch (e) {}
    save(name, text).then(function (ok) {
      say.textContent = (ok ? 'Saved ' + name + '. ' : '') + (copied ? 'The feedback is copied too: paste it in your chat.' : ok ? '' : 'This page can\u2019t save or copy here.');
    });
  });
  async function save(name, text) {
    if (window.claude && window.claude.use) {
      try { var dl = await window.claude.use('downloads'); await dl.save({ filename: name, data: text }); return true; } catch (e) { return false; }
    }
    try {
      var url = URL.createObjectURL(new Blob([text], { type: 'application/json' })), a = document.createElement('a');
      a.href = url; a.download = name; a.hidden = true; document.body.appendChild(a); a.click();
      setTimeout(function () { a.remove(); URL.revokeObjectURL(url); }, 1000);
      return true;
    } catch (e) { return false; }
  }
  window.BA_SESSION = { open: open, feedbackOf: feedbackOf, pages: pages, digestOf: digestOf };
  list();
  open(1);
})();
`;

/** One page's HTML from a built page, a page that still loads the kit by address, or a review.json, with the local
 * pictures, clips and sounds it names put inside it, since in the session the page no longer sits beside them. */
export function pageHtml(file) {
  const src = resolve(file), base = dirname(src), text = readText(src);
  let html;
  if (/\.json$/i.test(file)) {
    const spec = withRounds(withOthers(withModels(slashed(JSON.parse(text), base), src), src), src);
    // names with other letters or spaces than the pattern below looks for ("体力バー (2).png")
    html = specToHtml(spec, 'inline', picturesIn(filesOf(spec, base).filter((f) => /[^\w./-]/.test(f)), base, { each: Infinity, all: Infinity }).pictures);
  }
  else html = text.replace(/<script\s+src=["'][^"']*review-kit(?:\.min)?\.js["'][^>]*>\s*<\/script>/i, () => `<script>\n${kitText()}\n</script>`);
  const own = new Set(Object.keys(JSON.parse(/<script type="application\/json" id="rk-files">\s*([\s\S]*?)\s*<\/script>/.exec(html)?.[1] || '{}')));
  const seen = new Map(), kit = `<script>\n${kitText()}\n</script>`;
  const inline = (part) => part.replace(/(?<![\w:/.-])((?:[\w-]+\/)*[\w.-]+\.(?:png|jpe?g|gif|webp|svg|mp4|webm|mp3|ogg|wav|m4a))(?![\w/-])/gi, (rel) => {
    if (own.has(rel)) return rel; // already in the page
    if (seen.has(rel)) return seen.get(rel);
    const f = normalize(join(base, rel));
    let out = rel;
    if ((f + sep).startsWith(base + sep) && existsSync(f) && statSync(f).isFile()) out = `data:${MIME[extname(f).toLowerCase()]};base64,${readFileSync(f).toString('base64')}`;
    seen.set(rel, out);
    return out;
  });
  return html.split(kit).map(inline).join(kit); // the kit itself is left as it is
}

/** The session page for [{ html }] pages. */
export function sessionHtml(pages, { title = 'Review session' } = {}) {
  const kit = `<script>\n${kitText()}\n</script>`;
  let kitUsed = false;
  const items = pages.map((p, i) => {
    let html = p.html;
    if (html.includes(kit)) { html = html.replace(kit, '<script data-ba-kit></script>'); kitUsed = true; } // the kit once, put back when the page opens
    const cfg = /<script type="application\/json" id="rk-config">\s*([\s\S]*?)\s*<\/script>/.exec(html);
    let c = {};
    try { c = cfg ? JSON.parse(cfg[1]) : {}; } catch {}
    return { n: i + 1, title: String(c.title || /<title>([^<]*)<\/title>/i.exec(html)?.[1] || `Page ${i + 1}`), question: String(c.question || ''), review: String(c.review || ''), round: +c.round || 1, html };
  });
  return generatorTag(`<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escHtml(title)}</title>
<meta name="claude:search" content="${escHtml(`${title}: ${items.length} review pages in one sitting`)}">
<style>
:root{color-scheme:light dark;--bg:light-dark(#f4f5f7,#101216);--panel:light-dark(#fff,#1a1d23);--fg:light-dark(#14171c,#e9ecf1);--mute:light-dark(#5d6573,#9aa3b2);--line:light-dark(#dde1e7,#2b3039);--acc:#5b5bf0}
*{box-sizing:border-box}html,body{height:100%;margin:0}body{display:grid;grid-template-columns:280px 1fr;background:var(--bg);color:var(--fg);font:14px/1.45 system-ui,-apple-system,Segoe UI,sans-serif}
aside{display:flex;flex-direction:column;gap:10px;padding:14px;border-right:1px solid var(--line);background:var(--panel);overflow:auto}
h1{font-size:16px;margin:0}.lead{margin:0;color:var(--mute);font-size:12px}
ol{list-style:none;margin:0;padding:0;display:grid;gap:4px}li button{all:unset;box-sizing:border-box;display:grid;grid-template-columns:22px 1fr;gap:2px 8px;width:100%;padding:8px;border-radius:9px;cursor:pointer}
li button:hover{background:color-mix(in srgb,var(--acc) 8%,transparent)}li button[aria-current=true]{background:color-mix(in srgb,var(--acc) 16%,transparent)}li button:focus-visible{outline:2px solid var(--acc)}
li i{grid-row:span 2;width:22px;height:22px;border-radius:50%;display:grid;place-items:center;font-style:normal;font-size:12px;font-weight:700;border:2px solid var(--line);color:var(--mute)}
li[data-state=open] i{border-color:var(--acc);color:var(--acc)}li[data-state=said] i{background:var(--acc);border-color:var(--acc);color:#fff}
li b{font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}li small{color:var(--mute);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.btn{font:inherit;font-weight:600;padding:9px 12px;border-radius:9px;border:1px solid var(--line);background:var(--panel);color:var(--fg);cursor:pointer}.btn.primary{background:var(--acc);border-color:var(--acc);color:#fff}.btn:disabled{opacity:.5;cursor:default}
.row{display:flex;gap:6px;flex-wrap:wrap}.say{min-height:18px;margin:0;font-size:12px;color:var(--mute)}
main{position:relative;min-width:0}main iframe{position:absolute;inset:0;width:100%;height:100%;border:0;background:var(--bg)}main iframe[hidden]{display:none}
.empty{display:grid;place-items:center;height:100%;color:var(--mute)}
@media (max-width:760px){body{grid-template-columns:1fr;grid-template-rows:auto 1fr}aside{border-right:0;border-bottom:1px solid var(--line);max-height:42vh}}
</style>
</head>
<body>
<aside>
<h1>${escHtml(title)}</h1>
<p class="lead">${items.length} review pages. Go through them in order, then send all your feedback at once.</p>
<ol id="ba-list"></ol>
<div class="row"><button class="btn" id="ba-next" title="The next page (Alt + →)">Next page →</button><button class="btn primary" id="ba-send" title="Save one file with your feedback on every page you opened, and copy it as text to paste">Send all</button></div>
<p class="say" id="ba-say" role="status"></p>
</aside>
<main id="ba-main"><div class="empty">Pick a page on the left, or press Next page.</div></main>
<script type="application/json" id="ba-pages">${json(items.map(({ html, ...rest }) => rest))}</script>
${items.map((p, i) => `<script type="application/json" id="ba-page-${i + 1}">${json(p.html)}</script>`).join('\n')}
${kitUsed ? `<script type="application/json" id="ba-kit">${json(kitText())}</script>` : ''}
<script>
${CLIENT.replace('__TITLE__', () => json(title))}</script>
</body>
</html>
`);
}

if (ran(import.meta.url)) {
  const args = process.argv.slice(2), take = (k) => { const i = args.indexOf(k); return i >= 0 ? args.splice(i, 2)[1] : null; };
  const out = take('--out') || 'session.html', title = take('--title') || 'Review session';
  if (args.length < 2) { console.error('usage: node tools/session.mjs <page.html | review.json> <page.html | review.json>... [--out session.html] [--title "..."]'); process.exit(2); }
  try {
    const html = sessionHtml(args.map((f) => ({ html: pageHtml(f) })), { title });
    mkdirSync(dirname(resolve(out)), { recursive: true });
    writeFileSync(out, html);
    console.log(`session ${relative(process.cwd(), resolve(out))}: ${args.length} pages (${args.map((f) => basename(dirname(resolve(f))) + '/' + basename(f)).join(', ')}), ${Math.round(html.length / 1024)} KB`);
  } catch (e) { console.error(`error: ${e.message}`); process.exit(1); }
}
