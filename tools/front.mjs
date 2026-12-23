// The gallery's front page: what this is in one glance, a way in for each kind of person, and the examples, grouped and
// searchable. One plain HTML file; the words are in gallery.mjs.
import { DOORS, GROUPS, SHORT, TRY } from './gallery.mjs';
import { ICONS } from '../maker/icons.js';

const REPO = 'https://github.com/Youtouch/BetterArtifacts', DOC = `${REPO}/blob/main/`;
const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const OWN = {
  pad: '<path d="M7.5 7h9a5 5 0 0 1 4.9 4l.8 4a2.7 2.7 0 0 1-4.7 2.2L15.5 15h-7l-2 2.2A2.7 2.7 0 0 1 1.8 15l.8-4a5 5 0 0 1 4.9-4zM8 9.5v3.5M6.2 11.2h3.6M15.5 10v.1M17.5 12.5v.1"/>',
  team: '<circle cx="9" cy="8.5" r="3.2"/><path d="M3 19c.4-3.4 2.8-5.2 6-5.2s5.6 1.8 6 5.2M15.5 5.7a3 3 0 0 1 0 5.6M17.5 14.2c2 .6 3.2 2.2 3.5 4.8"/>',
  find: '<circle cx="11" cy="11" r="6"/><path d="m15.5 15.5 4.5 4.5"/>',
};
const ico = (n) => `<svg class="i" viewBox="0 0 24 24" aria-hidden="true">${ICONS[n] || OWN[n] || ''}</svg>`;

/** cards: [{ d, title, about, files, preview, kb }], every example built into the gallery. */
export function frontPage(cards, { links = [] } = {}) {
  const by = Object.fromEntries(cards.map((c) => [c.d, c])), order = Object.keys(SHORT);
  const groupOf = (c) => SHORT[c.d]?.[0] || 'more', lineOf = (c) => SHORT[c.d]?.[1] || c.about;
  const sorted = [...cards].sort((a, b) => (order.indexOf(a.d) + 1 || 99) - (order.indexOf(b.d) + 1 || 99));
  const card = (c) => {
    const [what, hint] = TRY[c.d] || ['', ''], words = [c.title, lineOf(c), what, hint, c.about, c.d].join(' ').toLowerCase();
    return `<li class="card" data-g="${groupOf(c)}" data-w="${esc(words)}"><a class="open" href="examples/${esc(c.d)}/index.html">${c.preview ? `<img src="examples/${esc(c.d)}/${esc(c.preview)}" alt="" width="480" height="300" loading="lazy" decoding="async">` : `<span class="nopic">${ico(c.d === 'review-session' ? 'copy' : 'lock')}</span>`}<h3>${esc(c.title)}</h3><p>${esc(lineOf(c))}</p></a>${hint ? `<details><summary>What to try</summary><p>${esc(hint)}</p>${c.files.length ? `<p class="files">Files: ${c.files.map((f) => `<a href="examples/${esc(c.d)}/${esc(f)}" download>${esc(f.replace(/^feedback\//, ''))}</a>`).join(', ')}</p>` : ''}</details>` : ''}</li>`;
  };
  const groups = [...Object.entries(GROUPS), ...(cards.some((c) => groupOf(c) === 'more') ? [['more', ['More', '']]] : [])].filter(([g]) => cards.some((c) => groupOf(c) === g));
  const door = (x) => `<li class="door"><span class="di">${ico(x.icon)}</span><h3>${esc(x.who)}</h3><p>${esc(x.line)}</p><p class="go"><a class="btn" href="${esc(x.go[0])}">${esc(x.go[1])}</a><a href="${DOC}${x.guide}">Guide</a></p><p class="see">Try ${x.see.filter((d) => by[d]).map((d) => `<a href="examples/${d}/index.html">${esc(by[d].title)}</a>`).join(', ')}</p></li>`;
  const hero = by['dash-clips'] || cards.find((c) => c.preview), PROMPT = `Read ${REPO} and make me a review page: what we have now next to three ideas. Ask me what it should be about.`;
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>BetterArtifacts: show the options, get a clear answer</title>
<meta name="description" content="Review pages for games, apps, art, video and sound. One HTML file shows the options side by side; people compare, draw on them, pick one and send exact notes back. No account, no server, free and open source.">
<style>
:root{color-scheme:light dark;--bg:light-dark(#f3f4f6,#101216);--card:light-dark(#fff,#1a1d23);--ink:light-dark(#14171c,#e9ecf1);--mute:light-dark(#5a6270,#9aa3b2);--line:light-dark(#d9dde4,#2d323c);--soft:light-dark(#eceef2,#22262e);--acc:#5b5bf0;--acc-t:color-mix(in srgb,var(--acc) 74%,var(--ink));--tint:color-mix(in srgb,var(--acc) 12%,transparent)}
*{box-sizing:border-box}html{scroll-behavior:smooth;scroll-padding-top:130px;-webkit-text-size-adjust:100%}body{margin:0;background:var(--bg);color:var(--ink);font:16px/1.5 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}
h1,h2,h3,p,ul{margin:0;padding:0}ul{list-style:none}a{color:var(--acc-t)}:focus-visible{outline:2px solid var(--acc);outline-offset:2px;border-radius:6px}
.i{width:20px;height:20px;flex:none;fill:none;stroke:currentColor;stroke-width:1.7;stroke-linecap:round;stroke-linejoin:round}
.in{max-width:1180px;margin:0 auto;padding:0 24px}
.top{background:var(--card);border-bottom:1px solid var(--line)}.top .in{display:flex;align-items:center;gap:6px 22px;min-height:60px;flex-wrap:wrap}
.brand{display:flex;align-items:center;gap:10px;font-weight:700;color:inherit;text-decoration:none;margin-right:auto}.brand svg{width:28px;height:28px}
.top nav{display:flex;gap:4px 20px;flex-wrap:wrap}.top nav a{color:var(--ink);text-decoration:none;font-size:15px;padding:6px 0}.top nav a:hover{color:var(--acc-t)}
.btn{display:inline-flex;align-items:center;justify-content:center;min-height:42px;padding:8px 16px;border:1px solid var(--line);border-radius:10px;background:var(--card);color:var(--ink);font:inherit;font-weight:600;text-decoration:none;cursor:pointer}.btn:hover{background:var(--soft)}
.btn.main{background:var(--acc);border-color:var(--acc);color:#fff}.btn.main:hover{background:color-mix(in srgb,var(--acc) 88%,#000)}
.hero{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.1fr);gap:48px;align-items:center;padding-top:56px;padding-bottom:60px}
.hero h1{font-size:clamp(34px,4.6vw,54px);line-height:1.06;font-weight:780;letter-spacing:-.032em;text-wrap:balance}
.hero .lead{margin:18px 0 24px;font-size:18px;color:var(--mute);max-width:46ch;text-wrap:pretty}.row{display:flex;flex-wrap:wrap;gap:10px 12px;align-items:center}.hero .btn{min-height:50px;padding:10px 22px;font-size:17px}
.facts{margin-top:18px;color:var(--mute);font-size:14.5px}
.shot{display:block;color:inherit;text-decoration:none}.shot img{display:block;width:100%;height:auto;border-radius:14px;border:1px solid var(--line);box-shadow:0 24px 70px -20px #0006}.shot span{display:block;margin-top:12px;text-align:center;color:var(--mute);font-size:14.5px}.shot:hover span{color:var(--acc-t)}
h2{font-size:28px;line-height:1.2;letter-spacing:-.02em;font-weight:720}
.doors{display:grid;grid-template-columns:repeat(4,1fr);gap:14px;margin-top:18px}
.door{display:flex;flex-direction:column;gap:8px;padding:18px;background:var(--card);border:1px solid var(--line);border-radius:16px}.door h3{font-size:18px;letter-spacing:-.01em}.door>p{font-size:15px;color:var(--mute)}
.di{display:grid;place-items:center;width:42px;height:42px;border-radius:12px;background:var(--tint);color:var(--acc-t)}.di .i{width:23px;height:23px}
.door .btn{white-space:nowrap}
@supports (grid-template-rows:subgrid){.door{display:grid;grid-template-rows:subgrid;grid-row:span 5;row-gap:8px;align-items:start}} /* buttons and links line up from card to card */
.door .go{display:flex;align-items:center;gap:14px;margin-top:auto;padding-top:6px}.door .see{font-size:14px;padding-top:10px;border-top:1px solid var(--line)}
.ex{padding-top:64px}.exhead{display:flex;align-items:end;justify-content:space-between;gap:12px 24px;flex-wrap:wrap}.exhead p{color:var(--mute);margin-top:4px}
.bar{position:sticky;top:0;z-index:2;background:var(--bg);padding:12px 0;margin-top:8px}.bar .in{display:flex;gap:12px;align-items:center}
.find{position:relative;flex:0 0 250px}.find .i{position:absolute;left:12px;top:11px;color:var(--mute);pointer-events:none}.find input{width:100%;height:42px;padding:0 12px 0 40px;border:1px solid var(--line);border-radius:10px;background:var(--card);color:inherit;font:inherit}
.chips{display:flex;gap:6px;overflow-x:auto;scrollbar-width:none;padding:2px}.chips::-webkit-scrollbar{display:none}.chips button{flex:none;border:1px solid var(--line);background:var(--card);color:inherit;font:inherit;font-size:14.5px;border-radius:99px;padding:7px 14px;cursor:pointer}.chips button:hover{border-color:var(--acc)}.chips button[aria-pressed=true]{background:var(--tint);border-color:var(--acc);color:var(--acc-t);font-weight:600}
.group{padding-top:26px}.group>h2{font-size:21px}.group>p{color:var(--mute);font-size:15px}.grid{display:grid;grid-template-columns:repeat(4,1fr);gap:16px;margin-top:12px}
.card{display:flex;flex-direction:column;background:var(--card);border:1px solid var(--line);border-radius:14px;overflow:hidden}.card:hover{border-color:var(--acc)}
.open{color:inherit;text-decoration:none;display:block;padding:0 14px 6px}.open img,.nopic{display:block;width:calc(100% + 28px);margin:0 -14px 12px;aspect-ratio:8/5;height:auto;object-fit:cover;object-position:top left;background:var(--soft);border-bottom:1px solid var(--line)}.nopic{display:grid;place-items:center;color:var(--mute)}.nopic .i{width:42px;height:42px}
.open h3{font-size:16.5px;line-height:1.3}.open:hover h3{color:var(--acc-t)}.open p{margin-top:3px;font-size:14.5px;color:var(--mute);line-height:1.45}
details{margin-top:auto;padding:0 14px 12px;font-size:14px}details p{color:var(--mute);margin-top:4px}summary{cursor:pointer;color:var(--acc-t);padding:4px 0;width:fit-content}.files{overflow-wrap:anywhere}
.none{padding:34px 0;color:var(--mute)}
.agent{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.1fr);gap:32px;align-items:center;margin-top:72px;padding:32px;background:var(--card);border:1px solid var(--line);border-radius:20px}.agent>div>p{color:var(--mute);margin:8px 0 0}
.say{border:1px solid var(--line);border-radius:12px;background:var(--soft);padding:14px}.say code{display:block;font:14px/1.55 ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;overflow-wrap:anywhere;margin-bottom:12px}
footer{margin-top:64px;padding:26px 0 40px;border-top:1px solid var(--line);color:var(--mute);font-size:14.5px}
[hidden]{display:none!important}
@media (max-width:1080px){.doors{grid-template-columns:repeat(2,1fr)}.grid{grid-template-columns:repeat(3,1fr)}}
@media (max-width:820px){.hero{grid-template-columns:1fr;gap:32px;padding-top:36px;padding-bottom:44px}.grid{grid-template-columns:repeat(2,1fr)}.agent{grid-template-columns:1fr;padding:22px}.bar .in{flex-direction:column;align-items:stretch;gap:8px}.find{flex:none}}
@media (max-width:540px){.in{padding:0 16px}.doors{grid-template-columns:1fr}.grid{gap:10px}.open{padding:0 10px 6px}.open img,.nopic{width:calc(100% + 20px);margin:0 -10px 10px}.open h3{font-size:15px}.open p{font-size:13.5px}.card details{padding:0 10px 10px}h2{font-size:24px}.hero .btn{flex:1}.ex{padding-top:48px}}
@media (prefers-reduced-motion:reduce){html{scroll-behavior:auto}}
</style></head><body>
<header class="top"><div class="in"><a class="brand" href="./"><svg viewBox="0 0 32 32" aria-hidden="true"><rect width="32" height="32" rx="8" fill="#5b5bf0"/><path d="M8 9h7v14H8zM17 9h7v14h-7z" fill="none" stroke="#fff" stroke-width="2.4"/></svg>BetterArtifacts</a><nav><a href="make/">Make a page</a><a href="connect/">Your apps</a><a href="#examples">Examples</a>${links.map(([href, words]) => `<a href="${esc(href)}">${esc(words)}</a>`).join('')}<a href="${REPO}#readme">GitHub</a></nav></div></header>
<main>
<section class="in hero"><div><h1>Show the options. Get a clear answer.</h1>
<p class="lead">A review page puts your versions side by side in one file. People compare them, draw on them, pick one and send back notes you can act on.</p>
<div class="row"><a class="btn main" href="make/">Make a review page</a><a class="btn" href="#examples">Try an example</a></div>
<p class="facts">Free and open source. No account, no upload, nothing to install.</p></div>
${hero ? `<a class="shot" href="examples/${hero.d}/index.html"><img src="examples/${hero.d}/${hero.preview}" alt="A review page with four versions of a game clip side by side, and a panel to rate and pick one" width="960" height="600"><span>This one is live. Open it and draw on it.</span></a>` : ''}</section>
<section class="in"><h2>Where do you start?</h2><ul class="doors">${DOORS.map(door).join('')}</ul></section>
<section class="ex" id="examples"><div class="in exhead"><div><h2>${cards.length} pages to try</h2><p>Each one runs in your browser. Nothing you do on it is sent anywhere.</p></div></div>
<div class="bar"><div class="in"><label class="find">${ico('find')}<input type="search" placeholder="Search the examples" aria-label="Search the examples"></label><div class="chips" role="group" aria-label="Show"><button type="button" data-g="" aria-pressed="true">All</button>${groups.map(([g, [name, , short]]) => `<button type="button" data-g="${g}" aria-pressed="false" title="${esc(name)}">${esc(short || name)}</button>`).join('')}</div></div></div>
<div class="in">${groups.map(([g, [name, line]]) => `<section class="group" data-g="${g}"><h2>${esc(name)}</h2><p>${esc(line)}</p><ul class="grid">${sorted.filter((c) => groupOf(c) === g).map(card).join('\n')}</ul></section>`).join('\n')}
<p class="none" hidden>Nothing here matches that. <a href="make/">Make a page of your own</a> instead?</p></div></section>
<section class="in"><div class="agent"><div><h2>Working with a coding agent?</h2><p>Ask it for a review page instead of a wall of text. It builds the page from your project's own values, and your answer goes straight back into the code or the game engine.</p><p><a href="${REPO}#with-a-coding-agent">How to set it up</a></p></div><div class="say"><code id="say">${esc(PROMPT)}</code><button class="btn" type="button" id="copy">Copy for your agent</button></div></div></section>
</main>
<footer><div class="in"><p>Every page is one HTML file: it works opened from disk, on any web host or as a Claude artifact. <a href="${REPO}">Source and guides on GitHub</a>, Apache 2.0. <a href="${REPO}/archive/refs/heads/gh-pages.zip">Download all of this as a zip</a>.</p></div></footer>
<script>
(function () {
  var q = document.querySelector('.find input'), chips = [].slice.call(document.querySelectorAll('.chips button')), cards = [].slice.call(document.querySelectorAll('.card')), groups = [].slice.call(document.querySelectorAll('.group')), g = '';
  function show() {
    var words = q.value.toLowerCase().split(/\\s+/).filter(Boolean), n = 0;
    cards.forEach(function (c) { var on = (!g || c.dataset.g === g) && words.every(function (w) { return c.dataset.w.indexOf(w) >= 0; }); c.hidden = !on; if (on) n++; });
    groups.forEach(function (s) { s.hidden = !s.querySelector('.card:not([hidden])'); });
    document.querySelector('.none').hidden = n > 0;
  }
  q.addEventListener('input', show);
  chips.forEach(function (b) { b.addEventListener('click', function () { g = b.dataset.g; chips.forEach(function (x) { x.setAttribute('aria-pressed', String(x === b)); }); show(); var t = document.getElementById('examples').getBoundingClientRect().top; if (t < 0) document.getElementById('examples').scrollIntoView(); }); });
  document.getElementById('copy').addEventListener('click', function () { var b = this, t = document.getElementById('say'); function ok() { b.textContent = 'Copied'; setTimeout(function () { b.textContent = 'Copy for your agent'; }, 2500); } function sel() { var r = document.createRange(); r.selectNodeContents(t); getSelection().removeAllRanges(); getSelection().addRange(r); } if (navigator.clipboard) navigator.clipboard.writeText(t.textContent).then(ok, sel); else sel(); });
})();
</script>
</body></html>
`;
}
