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
import { filesOf, picturesIn, slashed, specToHtml, withModels, withOthers, withRounds, revisionsOf } from './review.mjs';
import { generatorTag } from './version.mjs';
import { ran } from './say.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const kitText = () => readFileSync(join(root, 'kit/review-kit.js'), 'utf8').replace(/<\/script/gi, '<\\/script');
const json = (v) => JSON.stringify(v).replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
const escHtml = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const MIME = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.mp4': 'video/mp4', '.webm': 'video/webm', '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg', '.wav': 'audio/wav', '.m4a': 'audio/mp4' };
// The session page's own script. String.raw keeps its backslashes as written.
const CLIENT = String.raw`(function () {
  var pages = JSON.parse(document.getElementById('ba-pages').textContent), frames = {}, said = {}, cur = 0, ask = 0, waiting = {}, handed = '', stale = false, box = null;
  var title = __TITLE__;
  var $ = function (id) { return document.getElementById(id); };
  var TICK = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  // Which pages were opened and where you were, so a reload brings the session back and Send all leaves none out.
  var KEY = 'ba-session:' + title + '|' + pages.map(function (p) { return p.review + '-r' + p.round; }).join('|');
  function keep() { try { localStorage.setItem(KEY, JSON.stringify({ cur: cur, seen: Object.keys(frames).map(Number) })); } catch (e) {} }
  function kept() { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { return {}; } }
  function theme() { var v = ''; try { v = localStorage.getItem('rk:theme'); } catch (e) {} if (v === 'light' || v === 'dark') document.documentElement.dataset.theme = v; else delete document.documentElement.dataset.theme; }
  function has(n) { return !!(said[n] && said[n].any); }
  function words(p) { return has(p.n) ? said[p.n].said || 'Feedback in' : frames[p.n] ? (cur === p.n ? 'You are here' : 'Nothing said yet') : 'Not opened yet'; }
  function list() {
    $('ba-list').innerHTML = pages.map(function (p) {
      var st = has(p.n) ? 'said' : frames[p.n] ? 'open' : 'new', w = words(p);
      return '<li data-state="' + st + '"><button data-n="' + p.n + '" aria-current="' + (cur === p.n) + '" title="' + esc(p.title + ': ' + w + (p.question ? '. ' + p.question : '')) + '"><i>' + (st === 'said' ? TICK : p.n) + '</i><b>' + esc(p.title) + '</b><small>' + esc(w) + '</small></button></li>';
    }).join('');
    var last = cur >= pages.length, p = pages[cur - 1];
    $('ba-next').disabled = last; $('ba-next').hidden = last;
    $('ba-send').classList.toggle('ready', pages.some(function (x) { return has(x.n); }));
    $('ba-at').innerHTML = p ? '<b>' + esc(p.title) + '</b><small>Page ' + cur + ' of ' + pages.length + '</small>' : '';
    $('ba-say').classList.toggle('hint', !handed);
    $('ba-say').textContent = handed ? (stale ? 'Changed since: send all again' : 'Copied and saved, ' + handed) : 'Go through them, then send all at once';
    var on = $('ba-list').querySelector('[aria-current=true]'), box0 = $('ba-list');
    if (on && box0.scrollWidth > box0.clientWidth) box0.scrollLeft = on.offsetLeft - box0.offsetLeft - (box0.clientWidth - on.offsetWidth) / 2;
  }
  function make(n) {
    var p = pages[n - 1], html = JSON.parse($('ba-page-' + n).textContent), kit = $('ba-kit');
    if (kit) html = html.replace('<script data-ba-kit><\/script>', function () { return '<script>window.BA_PAGE={n:' + n + ',of:' + pages.length + '}<\/script><script>\n' + JSON.parse(kit.textContent) + '\n</' + 'script>'; });
    var f = document.createElement('iframe'), all = location.protocol === 'file:' ? ' *' : ''; // from a file, a frame is no "same site" to the browser
    f.title = p.title; f.dataset.n = n; f.setAttribute('allow', ['microphone', 'display-capture', 'clipboard-write', 'fullscreen', 'gamepad'].map(function (x) { return x + all; }).join('; '));
    f.ready = new Promise(function (ok) { f.addEventListener('load', function () { setTimeout(ok, 50); }); setTimeout(ok, 10000); });
    f.srcdoc = html;
    $('ba-main').appendChild(f); frames[n] = f;
    return f;
  }
  function tell(n, type, more) { try { frames[n].contentWindow.postMessage(Object.assign({ type: 'ba-session:' + type }, more), '*'); } catch (e) {} }
  function open(n) {
    if (!pages[n - 1]) return;
    var was = cur; cur = n;
    if (was && was !== n && frames[was]) tell(was, 'away');
    var fresh = !frames[n]; if (fresh) make(n);
    for (var k in frames) { frames[k].hidden = +k !== n; frames[k].classList.remove('back'); }
    if (!fresh && was !== n) tell(n, 'here');
    try { frames[n].focus(); } catch (e) {}
    menu(false); keep(); list();
  }
  // After a reload: the pages you had opened come back too, one after another, out of sight but at their full size.
  async function bringBack(ns) {
    for (var i = 0; i < ns.length; i++) {
      var n = ns[i]; if (frames[n] || !pages[n - 1]) continue;
      var f = make(n); f.classList.add('back'); await f.ready;
      await new Promise(function (ok) { setTimeout(ok, 400); });
      if (cur !== n) { f.hidden = true; f.classList.remove('back'); tell(n, 'away'); }
    }
    keep(); list();
  }
  // Each page answers with its feedback when asked (the kit does this only inside a session's frame).
  function answerOf(n) {
    var f = frames[n]; if (!f) return Promise.resolve(null);
    return f.ready.then(function () { return new Promise(function (ok) {
      if (!f.contentWindow) return ok(null);
      var id = ++ask; waiting[id] = ok; ok.page = +n;
      f.contentWindow.postMessage({ type: 'ba-session:feedback', id: id }, '*');
      setTimeout(function () { if (waiting[id]) { delete waiting[id]; ok(null); } }, 3000);
    }); });
  }
  function feedbackOf(n) { return answerOf(n).then(function (a) { return a && a.doc; }); }
  // One document of every page you said something on: each page makes its own sheet, and they print one after another.
  function sheetOf(n) {
    var f = frames[n], away = f.hidden;
    if (away) { f.classList.add('back'); f.hidden = false; } // it draws its pictures at its full size, out of sight
    return new Promise(function (ok) {
      var id = ++ask; waiting[id] = ok; ok.page = +n;
      setTimeout(function () { f.contentWindow.postMessage({ type: 'ba-session:sheet', id: id }, '*'); }, away ? 300 : 0);
      setTimeout(function () { if (waiting[id]) { delete waiting[id]; ok(null); } }, 20000);
    }).then(function (x) { if (away && cur !== +n) { f.hidden = true; } f.classList.remove('back'); return x; });
  }
  async function sheets(got, who) {
    var old = $('ba-sheet'); if (old) old.remove();
    var all = document.createElement('div'), n = 0; all.id = 'ba-sheet';
    all.innerHTML = '<section><p>Review summary' + (who ? ', from ' + esc(who) : '') + ', ' + esc(new Date().toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' })) + '</p><h1>' + esc(title) + '</h1><ol>'
      + pages.map(function (p, i) { return '<li><b>' + esc(p.title) + '</b>' + (p.question ? '<br>' + esc(p.question) : '') + '<br><span>' + esc(got[i] ? got[i].said || 'Feedback in' : 'Nothing said') + '</span></li>'; }).join('') + '</ol></section>';
    for (var i = 0; i < pages.length; i++) {
      if (!got[i]) continue;
      var x = await sheetOf(pages[i].n);
      if (!x || !x.html.trim()) throw Object.assign(new Error('Missing print sheet'), { missingPage: i + 1 });
      var box = document.createElement('section'), css = document.createElement('style'), in_ = document.createElement('div'), sh = box.attachShadow({ mode: 'open' });
      css.textContent = x.css.replace(/:root((?:\[[^\]]*\]|:not\([^)]*\))*)/g, function (m, a) { return a ? ':host(' + a + ')' : ':host'; }); in_.className = 'rk-print'; in_.innerHTML = x.html; // its styles stay its own
      sh.append(css, in_); all.appendChild(box); n++;
      var faces = x.css.match(/@font-face\s*\{[^}]*\}/g); // a font only counts for the whole page
      if (faces) { var ff = document.createElement('style'); ff.textContent = faces.join('\n'); all.appendChild(ff); }
    }
    document.body.appendChild(all);
    await Promise.race([Promise.all([].concat.apply([], [].map.call(all.querySelectorAll('section'), function (b) { return b.shadowRoot ? [].slice.call(b.shadowRoot.querySelectorAll('img')) : []; })).map(function (im) { return im.decode ? im.decode().catch(function () {}) : 0; })), new Promise(function (ok) { setTimeout(ok, 3000); })]);
    return n;
  }
  function saidSomething(doc) { return !!(doc && (doc.pick || doc.overall || doc.approval || (doc.checklist && doc.checklist.items.some(function (x) { return x.verdict || x.note; })) || Object.keys(doc.options || {}).length)); }
  addEventListener('message', function (e) {
    var d = e.data; if (!d || typeof d.type !== 'string') return;
    var from = 0; for (var k in frames) if (frames[k].contentWindow === e.source) from = +k;
    if (d.type === 'ba-session:feedback-is' && typeof d.id === 'number' && waiting[d.id] && waiting[d.id].page === from) // only the page that was asked can answer
      { var ok = waiting[d.id]; delete waiting[d.id]; return ok(d.doc ? { doc: d.doc, any: 'any' in d ? d.any : saidSomething(d.doc), said: d.said || '', plain: d.plain || '' } : null); }
    if (d.type === 'ba-session:sheet-is' && typeof d.id === 'number' && waiting[d.id] && waiting[d.id].page === from) { var ok2 = waiting[d.id]; delete waiting[d.id]; return ok2(d.sheet && typeof d.sheet.html === 'string' && typeof d.sheet.css === 'string' ? d.sheet : null); }
    if (!from) return;
    if (d.type === 'ba-session:said') { var was = JSON.stringify(said[from] || 0), now = { any: !!d.any, said: String(d.said || ''), name: String(d.name || '') }; said[from] = now; if (handed && was !== '0' && was !== JSON.stringify(now)) stale = true; list(); }
    if (d.type === 'ba-session:next') open(Math.min(pages.length, from + 1));
    if (d.type === 'ba-session:go') open(Math.max(1, Math.min(pages.length, from + (d.by > 0 ? 1 : -1))));
    if (d.type === 'ba-session:send') sendAll();
  });
  function digestOf(docs) {
    var who = (docs.filter(Boolean).map(function (d) { return d.reviewer; }).filter(Boolean)[0]) || '';
    var L = ['SESSION "' + title + '": ' + pages.length + ' pages, ' + docs.filter(Boolean).length + ' reviewed' + (who ? ' (from ' + who + ')' : '')];
    pages.forEach(function (p, i) {
      var d = docs[i];
      L.push('=== ' + p.n + ' of ' + pages.length + ': ' + (d ? '' : p.review + ' r' + p.round + ' "' + p.title + '": not reviewed'));
      if (d) L.push(d.digest || '');
    });
    return L.join('\n');
  }
  function menu(on) { $('ba-list').classList.toggle('open', on); $('ba-at').setAttribute('aria-expanded', on); }
  $('ba-at').addEventListener('click', function () { menu(!$('ba-list').classList.contains('open')); });
  $('ba-list').addEventListener('click', function (e) { var b = e.target.closest('button[data-n]'); if (b) open(+b.dataset.n); });
  $('ba-next').addEventListener('click', function () { open(Math.min(pages.length, cur + 1)); });
  addEventListener('keydown', function (e) {
    if (e.key === 'Escape') { if (box) close(); menu(false); }
    if (box) return;
    if (e.altKey && e.key === 'ArrowRight') { e.preventDefault(); open(Math.min(pages.length, cur + 1)); }
    if (e.altKey && e.key === 'ArrowLeft') { e.preventDefault(); open(Math.max(1, cur - 1)); }
  });

  /* The card over the page: first, once, what is missing; then what was handed over and what to do with it. */
  function card(html, focus) {
    if (box) box.remove();
    box = document.createElement('div'); box.className = 'veil';
    box.innerHTML = '<div class="card" role="dialog" aria-modal="true" aria-labelledby="ba-h">' + html + '</div>';
    box.addEventListener('click', function (e) { if (e.target === box || e.target.closest('[data-close]')) close(); });
    document.body.appendChild(box);
    var f = box.querySelector(focus || '.primary'); if (f) f.focus();
    return box;
  }
  function close() { if (box) box.remove(); box = null; $('ba-send').focus(); }
  function rows(got) {
    return '<ul class="pages">' + pages.map(function (p, i) {
      return '<li' + (got[i] ? ' class="in"' : '') + '><i>' + (got[i] ? TICK : p.n) + '</i><span><b>' + esc(p.title) + '</b><small>' + esc(got[i] ? got[i].said || 'Feedback in' : frames[p.n] ? 'Opened, nothing said' : 'Not opened') + '</small></span>' + (got[i] ? '' : '<button class="btn" data-go="' + p.n + '" title="Go to ' + esc(p.title) + '">Open</button>') + '</li>';
    }).join('') + '</ul>';
  }
  function goes(b) { b.addEventListener('click', function (e) { var g = e.target.closest('[data-go]'); if (g) { close(); open(+g.dataset.go); } }); }
  async function sendAll(sure) {
    if (sure && sure.type) sure = false;
    var got = await Promise.all(pages.map(function (p) { return answerOf(p.n); }));
    got = got.map(function (a) { return a && a.any ? a : null; });
    var n = got.filter(Boolean).length;
    if (!n) return goes(card('<header><h2 id="ba-h">Nothing to send yet</h2><button class="x" data-close aria-label="Close" title="Close">×</button></header><p>Pick one, rate it or leave a note on a page first.</p>' + rows(got) + '<div class="btns"><button class="btn primary" data-close>Back to the page</button></div>'));
    if (n < pages.length && sure !== true) {
      var left = pages.length - n, c = card('<header><h2 id="ba-h">' + (left === 1 ? 'One page has nothing from you' : left + ' pages have nothing from you') + '</h2><button class="x" data-close aria-label="Close" title="Close">×</button></header><p>You can open ' + (left === 1 ? 'it' : 'them') + ' first, or send what you have.</p>' + rows(got) + '<div class="btns"><button class="btn primary" data-sure>Send ' + (n === 1 ? 'the one page' : 'the ' + n + ' pages') + '</button><button class="btn" data-close>Keep reviewing</button></div>');
      goes(c); c.querySelector('[data-sure]').addEventListener('click', function () { sendAll(true); });
      return;
    }
    var sentAt = new Date().toISOString(), docs = got.map(function (a) { if (!a) return null; var d = a.doc; d.status = 'sent'; d.sentAt = sentAt; delete d.state; return d; });
    var who = docs.filter(Boolean).map(function (d) { return d.reviewer; }).filter(Boolean)[0];
    var out = { format: 'betterartifacts.session/1.3', title: title, status: 'sent', sentAt: sentAt, pages: docs.filter(Boolean), digest: digestOf(docs) };
    if (who) out.reviewer = who;
    var plain = title + (who ? ', from ' + who : '') + '\n\n' + pages.map(function (p, i) { return got[i] ? got[i].plain : p.title + ': nothing said'; }).join('\n\n\n');
    var text = JSON.stringify(out, null, 1), name = (title.toLowerCase().replace(/[^\w-]+/g, '-').replace(/^-+|-+$/g, '') || 'review') + (who ? '-' + who.toLowerCase().replace(/[^\p{L}\p{M}\p{N}_-]+/gu, '-') : '') + '.session.json';
    var copied = await copy(out.digest), saved = await save(name, text);
    if (copied || saved) { handed = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }); stale = false; }
    var b = card('<header><h2 id="ba-h">' + TICK + (copied ? 'Copied. Now paste it in your chat' : 'Your feedback is ready to hand over') + '</h2><button class="x" data-close aria-label="Close" title="Close">×</button></header>'
      + '<p>This file has no server, so nothing was uploaded: nobody has it until you hand over the text or the file.</p>'
      + '<section><div><b>' + (copied ? 'Copied as text' : 'As text') + '</b><p>' + (copied ? (n === 1 ? 'Paste it' : n === 2 ? 'Both pages in one: paste it' : 'All ' + n + ' pages in one: paste it') + ' in the chat with your agent.' : 'This browser blocked copying. Press Copy, or select the text below.') + '</p><p>For a person, <button class="link" data-plain title="The same feedback in full sentences, with no codes or file paths">copy it in plain words</button> instead.</p></div><button class="btn' + (copied ? '' : ' primary') + '" data-copy>' + (copied ? 'Copy again' : 'Copy') + '</button></section>'
      + '<section><div><b>' + (saved ? 'Saved as one file' : 'As one file') + '</b><p>' + (saved ? '<code>' + esc(name) + '</code> is in your downloads, with every page in it.' : 'This page can\u2019t save files here.') + '</p></div><button class="btn" data-save>' + (saved ? 'Save again' : 'Save') + '</button></section>'
      + '<section><div><b>On paper or as a PDF</b><p>Your pick, notes and marked pictures from ' + (n === 1 ? 'that page' : n === 2 ? 'both pages' : 'all ' + n + ' pages') + ', in one document.</p></div><button class="btn" data-print>Print</button></section>'
      + (who ? '' : '<label class="who"><span>Your name</span><input maxlength="40" placeholder="So they know whose it is" title="Add it, and the text is copied and the file saved again with your name"></label>')
      + rows(got)
      + '<details' + (copied ? '' : ' open') + '><summary>See the text</summary><pre>' + esc(out.digest) + '</pre></details>'
      + '<p class="did" role="status"></p><div class="btns"><button class="btn primary" data-close>Done</button></div>', copied ? '.btns .primary' : '[data-copy]');
    goes(b); list();
    var did = b.querySelector('.did'), pre = b.querySelector('pre');
    async function again(t, ok) { pre.textContent = t; if (await copy(t)) did.textContent = ok; else { pre.parentElement.open = true; getSelection().selectAllChildren(pre); did.textContent = 'Copy was blocked. The text is selected: press Ctrl+C or Cmd+C.'; } }
    b.querySelector('[data-copy]').addEventListener('click', function () { again(out.digest, 'Copied.'); });
    b.querySelector('[data-plain]').addEventListener('click', function () { again(plain, 'Copied in plain words. Paste it in a mail, a message or a ticket.'); });
    b.querySelector('[data-save]').addEventListener('click', async function () { did.textContent = (await save(name, text)) ? 'Saved again.' : 'This page can\u2019t save files here.'; });
    b.querySelector('[data-print]').addEventListener('click', async function (e) {
      var bt = e.currentTarget, was = document.title; if (bt.disabled) return;
      bt.disabled = true; did.textContent = 'Putting the pages together…';
      try {
        await sheets(got, who);
        document.title = title + (who ? ', ' + who : ''); // the name a saved PDF gets
        did.textContent = ''; window.print();
      } catch (x) { did.textContent = x.missingPage ? 'Could not prepare page ' + x.missingPage + '. Open that page and try printing again.' : 'This page can\u2019t print here. On each page, Other ways has a summary to save.'; }
      document.title = was; bt.disabled = false;
    });
    var nm = b.querySelector('.who input');
    if (nm) nm.addEventListener('change', function () {
      var v = nm.value.trim(); if (!v) return;
      try { localStorage.setItem('rk:reviewer', v); } catch (e) {}
      Object.keys(frames).forEach(function (k) { tell(k, 'name', { name: v }); });
      setTimeout(function () { sendAll(true); }, 100);
    });
  }
  $('ba-send').addEventListener('click', sendAll);
  async function copy(t) { try { await navigator.clipboard.writeText(t); return true; } catch (e) { return false; } }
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
  addEventListener('storage', theme); addEventListener('resize', list);
  theme();
  var k0 = kept();
  open(pages[k0.cur - 1] ? k0.cur : 1);
  if (Array.isArray(k0.seen) && k0.seen.length > 1) frames[cur].ready.then(function () { bringBack(k0.seen); });
})();
`;

/** One page's HTML from a built page, a page that still loads the kit by address, or a review.json, with the local
 * pictures, clips and sounds it names put inside it, since in the session the page no longer sits beside them. */
export function pageHtml(file) {
  const src = resolve(file), base = dirname(src), text = readFileSync(src, 'utf8');
  let html;
  if (/\.json$/i.test(file)) {
    const spec = withRounds(withOthers(withModels(slashed(JSON.parse(text), base), src), src), src);
    const revisions = revisionsOf(src, spec);
    if (revisions.length) {
      const { pictures } = picturesIn(filesOf(spec, base), base, { each: Infinity, all: Infinity, clips: true });
      return specToHtml(spec, 'inline', pictures, revisions);
    }
    html = specToHtml(spec);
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
  // Archived filenames are keys into their own saved files, never paths to today's files.
  const content = (s) => s.split(/(<script type="application\/json" id="rk-(?:round-\d+|assets)">[\s\S]*?<\/script>)/g).map((x, i) => i % 2 ? x : inline(x)).join('');
  return html.split(kit).map(content).join(kit);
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
:root{color-scheme:light dark;--bg:light-dark(#eef0f3,#111317);--panel:light-dark(#fff,#1a1d23);--fg:light-dark(#14171c,#e9ecf1);--mute:light-dark(#5d6573,#9aa3b2);--line:light-dark(#d9dde4,#2b3039);--soft:light-dark(#f2f4f7,#22262e);--acc:#5b5bf0;--acc-t:color-mix(in srgb,var(--acc) 72%,var(--fg));--tint:color-mix(in srgb,var(--acc) 13%,transparent);--hover:color-mix(in srgb,var(--fg) 7%,transparent)}
:root[data-theme=light]{color-scheme:light}:root[data-theme=dark]{color-scheme:dark}
*{box-sizing:border-box}html,body{height:100%;margin:0}[hidden]{display:none!important}
body{display:grid;grid-template-rows:auto minmax(0,1fr);height:100dvh;background:var(--bg);color:var(--fg);font:14px/1.45 system-ui,-apple-system,"Segoe UI",sans-serif}
button,input{font:inherit;color:inherit}:focus-visible{outline:2px solid var(--acc);outline-offset:1px}
.bar{position:relative;z-index:2;display:flex;align-items:center;gap:12px;min-width:0;padding:6px 12px;background:var(--bg);border-bottom:1px solid var(--line)}
h1{font-size:14px;font-weight:650;line-height:1.3;margin:0;flex:0 1 auto;min-width:64px;max-width:200px;overflow:hidden;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical}
nav{flex:1 1 0;min-width:0}
ol,.pages{list-style:none;margin:0;padding:0}#ba-list{display:flex;gap:4px;overflow-x:auto;scrollbar-width:none;padding:2px}
#ba-list li{flex:0 1 250px;min-width:128px}
#ba-list button{all:unset;box-sizing:border-box;display:grid;grid-template-columns:24px minmax(0,1fr);gap:0 8px;align-items:center;width:100%;padding:4px 10px 4px 6px;border-radius:9px;cursor:pointer}
#ba-list button:hover{background:var(--hover)}#ba-list button[aria-current=true]{background:var(--panel);box-shadow:0 0 0 1px var(--line)}#ba-list button:focus-visible{outline:2px solid var(--acc)}
li i{width:24px;height:24px;border-radius:50%;display:grid;place-items:center;font-style:normal;font-size:12px;font-weight:650;background:var(--hover);color:var(--mute)}#ba-list i{grid-row:span 2}
li svg,h2 svg{width:15px;height:15px;fill:none;stroke:currentColor;stroke-width:2.6;stroke-linecap:round;stroke-linejoin:round}
#ba-list button[aria-current=true] i{background:var(--tint);color:var(--acc-t)}li[data-state=said] i,#ba-list li[data-state=said] button i,.pages .in i{background:light-dark(#d9f3e0,#173d25);color:light-dark(#17713a,#6fdc92)}
#ba-list b,#ba-list small,#ba-at b{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}#ba-list b{font-size:13px;font-weight:600;line-height:1.35}#ba-list small{font-size:12px;line-height:1.3;color:var(--mute)}
.acts{display:flex;align-items:center;gap:8px;flex:none}#ba-say{margin:0;max-width:150px;font-size:12px;line-height:1.3;color:var(--mute);text-align:right}
.btn{font-weight:600;min-height:36px;padding:7px 14px;border-radius:9px;border:1px solid var(--line);background:var(--panel);cursor:pointer;white-space:nowrap}.btn:hover{border-color:color-mix(in srgb,var(--fg) 28%,var(--line))}
.btn.primary{background:var(--acc);border-color:var(--acc);color:#fff}.btn.primary:hover{filter:brightness(1.08)}#ba-send:not(.ready){background:var(--tint);border-color:transparent;color:var(--acc-t)}
#ba-at{display:none;flex:1 1 0;min-width:0;border:0;background:none;padding:2px 20px 2px 4px;min-height:40px;text-align:left;cursor:pointer;border-radius:9px;position:relative}#ba-at b,#ba-at small{display:block}#ba-at b{font-size:14px;line-height:1.3}#ba-at small{font-size:12px;color:var(--mute);line-height:1.3}
#ba-at::after{content:"";position:absolute;right:6px;top:50%;width:7px;height:7px;border:solid var(--mute);border-width:0 2px 2px 0;transform:translateY(-70%) rotate(45deg)}
main{position:relative;min-width:0;min-height:0}main iframe{position:absolute;inset:0;width:100%;height:100%;border:0;background:var(--bg)}main iframe.back{visibility:hidden}
.veil{position:fixed;inset:0;z-index:9;background:#0008;display:grid;place-items:center;padding:16px}
.card{width:100%;max-width:560px;max-height:calc(100dvh - 32px);overflow:auto;padding:18px 20px;border-radius:14px;background:var(--panel);border:1px solid var(--line);box-shadow:0 20px 60px #0006}
.card header{display:flex;align-items:flex-start;gap:8px}.card h2{flex:1;margin:0;font-size:17px;line-height:1.35;display:flex;gap:8px;align-items:center}.card h2 svg{flex:none;width:18px;height:18px;color:#34a853}.card p{margin:6px 0 0;font-size:13px;color:var(--mute);overflow-wrap:anywhere}
.x{flex:none;width:32px;height:32px;margin:-4px -6px 0 0;border:0;border-radius:8px;background:none;font-size:20px;line-height:1;cursor:pointer;color:var(--mute)}.x:hover{background:var(--hover)}
.card section{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:12px;align-items:center;margin-top:10px;padding:12px;border:1px solid var(--line);border-radius:11px}.card section p{margin:2px 0 0}
.link{border:0;background:none;padding:0;color:var(--acc-t);cursor:pointer;text-decoration:underline;text-underline-offset:2px}code{font:12px ui-monospace,Menlo,Consolas,monospace;color:var(--fg)}
.pages{margin:14px 0;display:grid;gap:10px}.pages li{display:grid;grid-template-columns:24px minmax(0,1fr) auto;gap:10px;align-items:center}.pages b{display:block;font-weight:600;line-height:1.35}.pages small{display:block;font-size:12px;color:var(--mute)}.pages .btn{min-height:32px;padding:4px 12px;font-weight:500}
.who{display:flex;gap:12px;align-items:center;margin-top:12px}.who span{flex:none}.who input{flex:1;min-width:0;min-height:36px;padding:6px 10px;border:1px solid var(--line);border-radius:9px;background:var(--soft)}
details{margin:10px 0}summary{cursor:pointer;font-size:13px;color:var(--mute)}pre{white-space:pre-wrap;overflow-wrap:anywhere;font:12px/1.5 ui-monospace,Menlo,Consolas,monospace;background:var(--soft);padding:10px;border-radius:9px;max-height:280px;overflow:auto;margin:8px 0 0}
.btns{display:flex;flex-wrap:wrap;gap:8px;margin-top:14px}.card .did{color:var(--fg)}.did:empty{display:none}
#ba-sheet{display:none}
@media print{html,body{display:block;height:auto;background:#fff;color:#16181d;color-scheme:light}body:has(#ba-sheet)>:not(#ba-sheet){display:none!important}#ba-sheet{display:block;font:13px/1.5 system-ui,-apple-system,"Segoe UI",sans-serif}#ba-sheet>section+section,#ba-sheet>style+section{break-before:page}#ba-sheet h1{display:block;max-width:none;font-size:25px;line-height:1.2;margin:2px 0 16px}#ba-sheet p,#ba-sheet span{color:#5d6573;margin:0}#ba-sheet ol{list-style:decimal;padding-left:22px;display:grid;gap:10px}}
@page{margin:14mm 13mm}
@media (max-width:1100px){#ba-say{display:none}}@media (max-width:1500px){#ba-say.hint{display:none}}@media (max-width:900px){h1{max-width:130px}}
@media (pointer:coarse){.btn{min-height:40px}.x{width:40px;height:40px}.pages .btn{min-height:40px}}
@media (max-width:760px){h1{display:none}.bar{gap:6px;padding:4px 8px}nav{display:contents}#ba-at{display:block}.btn{padding:7px 12px}
#ba-list{display:none;position:absolute;left:8px;right:8px;top:calc(100% + 4px);max-height:70dvh;overflow:auto;flex-direction:column;padding:8px;border:1px solid var(--line);border-radius:12px;background:var(--panel);box-shadow:0 12px 36px #0004}#ba-list.open{display:flex}#ba-list li{flex:none}#ba-list button{padding:7px 8px}#ba-list button[aria-current=true]{background:var(--tint);box-shadow:none}
.card section{grid-template-columns:minmax(0,1fr)}.card section .btn{justify-self:start}}
</style>
</head>
<body>
<div class="bar">
<h1 title="${escHtml(title)}">${escHtml(title)}</h1>
<nav aria-label="Pages in this session"><button id="ba-at" aria-expanded="false" title="All pages in this session"></button><ol id="ba-list"></ol></nav>
<div class="acts"><p id="ba-say" role="status"></p><button class="btn" id="ba-next" title="The next page (Alt + →)">Next page</button><button class="btn primary" id="ba-send" title="Save one file with your feedback on every page, and copy it as text to paste">Send all</button></div>
</div>
<main id="ba-main"></main>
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
