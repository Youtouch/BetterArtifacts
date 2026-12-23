// The gallery's front page: what this is in one glance, a way in for each kind of person, and the examples, grouped and
// searchable. One plain HTML file; the words are in gallery.mjs.
import { readFileSync } from 'node:fs';
import { APPS, DOORS, GROUPS, SHORT, SHOW, TRY } from './gallery.mjs';
import { ICONS } from '../maker/icons.js';

const here = (f) => readFileSync(new URL(`./front/${f}`, import.meta.url), 'utf8'), CSS = here('front.css'), JS = here('front.js');
export const SITE = 'https://youtouch.github.io/BetterArtifacts/';
const MARK = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="8" fill="#5b5bf0"/><path d="M8 9h7v14H8zM17 9h7v14h-7z" fill="none" stroke="#fff" stroke-width="2.4"/></svg>', iconTags = (up) => `<link rel="icon" href="data:image/svg+xml,${encodeURIComponent(MARK)}">\n<link rel="apple-touch-icon" href="${up}icon.png">`;
/** What a chat, LinkedIn or a search engine shows of a link: a title, a line and a picture (1200 x 627). */
// The bar at the top of the site's other pages, in their own colors, so nobody who follows a link is stuck there.
export const siteBar = (up = '../') => `<style>.site-bar{background:var(--card);border-bottom:1px solid var(--line)}.site-bar>div{max-width:1180px;margin:0 auto;padding:0 20px;display:flex;align-items:center;gap:6px 20px;min-height:56px}.site-bar a{color:var(--ink);text-decoration:none;font-size:15px;padding:8px 0;white-space:nowrap}.site-bar a:hover{text-decoration:underline}.site-bar a:first-child{display:flex;align-items:center;gap:10px;font-weight:700;font-size:16px;margin-right:auto}.site-bar svg{width:26px;height:26px}@media (max-width:480px){.site-bar .wide{display:none}}</style><header class="site-bar"><div><a href="${up}"><svg viewBox="0 0 32 32" aria-hidden="true"><rect width="32" height="32" rx="8" fill="#5b5bf0"/><path d="M8 9h7v14H8zM17 9h7v14h-7z" fill="none" stroke="#fff" stroke-width="2.4"/></svg>BetterArtifacts</a><a href="${up}make/">Make a page</a><a class="wide" href="${up}#examples">Examples</a></div></header>`;
export const cardTags = ({ title, line, path = '', picture = 'share.jpg' }) => [['og:type', 'website'], ['og:site_name', 'BetterArtifacts'], ['og:title', title], ['og:description', line], ['og:url', SITE + path], ['og:image', SITE + picture], ['og:image:type', 'image/jpeg'], ['og:image:width', '1200'], ['og:image:height', '627'], ['og:image:alt', title]].map(([p, c]) => `<meta property="${p}" content="${esc(c)}">`).join('\n') + `\n<meta name="twitter:card" content="summary_large_image">\n<link rel="canonical" href="${esc(SITE + path)}">\n${iconTags('../'.repeat(path.split('/').filter(Boolean).length))}`; // the icon by its near address: a page asks nothing of the web
/** What a wrong address shows. */
export const lostPage = () => `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Not here: BetterArtifacts</title>${iconTags(SITE)}<style>:root{color-scheme:light dark}body{margin:0;min-height:100vh;display:grid;place-content:center;justify-items:center;gap:14px;padding:24px;text-align:center;font:17px/1.5 system-ui,sans-serif;background:light-dark(#f5f5f8,#0e1014);color:light-dark(#12141a,#eceef3)}h1{margin:0;font-size:32px;letter-spacing:-.02em}p{margin:0}a{display:inline-block;padding:11px 20px;border-radius:10px;background:#5b5bf0;color:#fff;font-weight:600;text-decoration:none}</style></head><body><h1>That page is not here</h1><p>It may have moved. Every example is on the front page.</p><a href="/BetterArtifacts/">Go to the front page</a></body></html>`;
const REPO = 'https://github.com/Youtouch/BetterArtifacts', DOC = `${REPO}/blob/main/`;
const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const OWN = {
  pad: '<path d="M7.5 7h9a5 5 0 0 1 4.9 4l.8 4a2.7 2.7 0 0 1-4.7 2.2L15.5 15h-7l-2 2.2A2.7 2.7 0 0 1 1.8 15l.8-4a5 5 0 0 1 4.9-4zM8 9.5v3.5M6.2 11.2h3.6M15.5 10v.1M17.5 12.5v.1"/>',
  team: '<circle cx="9" cy="8.5" r="3.2"/><path d="M3 19c.4-3.4 2.8-5.2 6-5.2s5.6 1.8 6 5.2M15.5 5.7a3 3 0 0 1 0 5.6M17.5 14.2c2 .6 3.2 2.2 3.5 4.8"/>',
  drag: '<path d="m8.5 7-5 5 5 5M15.5 7l5 5-5 5"/>',
  go: '<path d="M5 12h14M13 6l6 6-6 6"/>',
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
  const PROMPT = `Read ${REPO} and make me a review page: what we have now next to three ideas. Ask me what it should be about.`;
  const shows = SHOW.filter((x) => by[x.d]), first = shows[0]?.d || cards[0]?.d || '';
  const big = (x) => { const c = by[x.d], pic = c.share || c.preview; return `<a class="big" href="examples/${x.d}/index.html"><div class="m">${pic ? `<img src="examples/${x.d}/${pic}" alt="" width="1200" height="627" loading="lazy" decoding="async">` : ''}${c.clip ? `<video data-src="examples/${x.d}/${c.clip}" muted loop playsinline preload="none" tabindex="-1" aria-hidden="true"></video>` : ''}</div><h3>${esc(x.title)}</h3><p>${esc(x.line)}</p><span class="go">Open it ${ico('go')}</span></a>`; };
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>BetterArtifacts: show the options, get a clear answer</title>
<meta name="description" content="Put your versions side by side in one file. People compare them, draw on them, pick one and send exact notes back. For games, apps, art, video and sound. Free and open source, no account.">
${cardTags({ title: 'Show the options. Get a clear answer.', line: 'Put your versions side by side in one file. People compare, draw on them, pick one and send exact notes back. Free and open source.' })}
<style>
${CSS}</style></head><body>
<header class="top"><div class="in"><a class="brand" href="./"><svg viewBox="0 0 32 32" aria-hidden="true"><rect width="32" height="32" rx="8" fill="#5b5bf0"/><path d="M8 9h7v14H8zM17 9h7v14h-7z" fill="none" stroke="#fff" stroke-width="2.4"/></svg>BetterArtifacts</a><nav><a href="make/">Make a page</a><a class="wide" href="connect/">Your apps</a><a class="wide" href="#examples">Examples</a>${links.map(([href, words]) => `<a href="${esc(href)}">${esc(words)}</a>`).join('')}<a href="${REPO}#readme">GitHub</a></nav></div></header>
<main>
<section class="in hero"><div><h1><span>Show the options.</span> <span>Get a clear answer.</span></h1>
<p class="lead">Put your versions side by side in one file. People compare them, draw on them, pick one and send back notes you can act on.</p>
<div class="cta"><div class="row" style="margin-top:22px"><a class="btn main" href="make/">Make a review page</a><a class="btn" href="#show">See what it can do</a></div>
<p class="facts">Free and open source. No account, no upload, nothing to install.</p></div></div>
<div class="try" data-full="examples/${first}/index.html"><p class="ask">Fire or frost?<small>This is live. Try it.</small></p>
<div class="pic"><img src="fire.webp" alt="A great bird of fire rises over a dark hall, wings wide open" width="960" height="540"><img class="b" src="frost.webp" alt="The same bird at the same moment, made of ice and northern light" width="960" height="540"><input type="range" min="0" max="100" value="50" aria-label="Compare fire and frost. Press Enter to leave a note"><span class="tag l">Fire</span><span class="tag r">Frost</span><div class="bar1"><span>${ico('drag')}</span></div></div>
<div class="say1" aria-live="polite"><p class="hint">Drag the line to compare.</p></div></div>
<p class="facts under">Free and open source. No account, no upload, nothing to install.</p></section>
${shows.length ? `<section class="in show" id="show"><h2>Not screenshots. The real thing.</h2><p class="sub">Play it, hear it, turn it around, change it. Then draw on it and send your answer.</p><div class="shows" data-n="${shows.length}">${shows.map(big).join('')}</div></section>` : ''}
<section class="in" id="make"><div class="make"><div><h2>Make one with your own files</h2><p class="sub">Right in your browser, in about a minute.</p><ol><li>Drop two or more versions: pictures, clips, sounds, 3D models, documents, web pages.</li><li>Ask your question and send the one file you get.</li><li>Drop their answers back in, and make round two.</li></ol></div>
<div><button type="button" class="dropin">${ico('drop')}<b class="fine">Drop your files here</b><b class="touch">Choose your files</b><span><span class="fine">or press to choose them. </span>They stay on your device.</span></button><input type="file" multiple hidden tabindex="-1"><p class="alt"><a href="make/#sample">Or see it work with a sample</a> · <a href="audio/index.html">Open Audio Desk</a></p></div></div></section>
<section class="in apps"><h2>It fits the apps you use</h2><p class="sub">Notes come out as markers on your timeline, layers over your picture, tickets, or a list a coding agent can act on. In a game engine, the pick goes back into your project.</p>
<ul>${APPS.map(([kind, list]) => `<li><b>${esc(kind)}</b><span>${esc(list)}</span></li>`).join('')}</ul><p class="more"><a class="btn" href="connect/">Take notes to your app</a> <a href="${DOC}docs/connect/README.md">All of them, and which ones we tried in the app itself</a></p></section>
<section class="in start"><h2>Where do you start?</h2><ul class="doors">${DOORS.map(door).join('')}</ul></section>
<section class="ex" id="examples"><div class="in exhead"><div><h2>All ${cards.length} examples</h2><p>Each one runs in your browser. Nothing you do on it is sent anywhere.</p></div></div>
<div class="bar"><div class="in"><label class="find">${ico('find')}<input type="search" placeholder="Search the examples" aria-label="Search the examples"></label><div class="chips" role="group" aria-label="Show"><button type="button" data-g="" aria-pressed="true">All</button>${groups.map(([g, [name, , short]]) => `<button type="button" data-g="${g}" aria-pressed="false" title="${esc(name)}">${esc(short || name)}</button>`).join('')}</div></div></div>
<div class="in">${groups.map(([g, [name, line]]) => `<section class="group" data-g="${g}"><h2>${esc(name)}</h2><p>${esc(line)}</p><ul class="grid">${sorted.filter((c) => groupOf(c) === g).map(card).join('\n')}</ul></section>`).join('\n')}
<p class="none" hidden>Nothing here matches that. <a href="make/">Make a page of your own</a> instead?</p></div></section>
<section class="in"><div class="agent"><div><h2>Working with a coding agent?</h2><p>Ask it for a review page instead of a wall of text. It builds the page from your project's own values, and your answer goes straight back into the code or the game engine.</p><p><a href="${REPO}#with-a-coding-agent">How to set it up</a></p></div><div class="say"><code id="say">${esc(PROMPT)}</code><button class="btn" type="button" id="copy">Copy for your agent</button></div></div></section>
<section class="in free"><h2>Free, open source, yours to change</h2><p class="sub">Apache 2.0. No server, no account, no tracking. If it saves you a meeting, a star helps others find it.</p><p class="row"><a class="btn main" href="${REPO}">Star it on GitHub</a><a class="btn" href="${REPO}/issues">Tell us what is missing</a></p></section>
</main>
<footer><div class="in"><p>Every page is one HTML file: it works opened from disk, on any web host or as a Claude artifact. <a href="${REPO}">Source and guides on GitHub</a>, Apache 2.0. <a href="${REPO}/archive/refs/heads/gh-pages.zip">Download all of this as a zip</a>.</p></div></footer>
<script>
${JS}</script>
</body></html>
`;
}
