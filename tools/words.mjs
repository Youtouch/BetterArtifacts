// A review page in the reviewer's language. The kit writes English; the page looks each line up in the list from kit/words.txt and
// shows it translated. The text and the file that come back stay English, so nothing that reads them changes. docs/LANGUAGES.md.
// No file reading here: the page maker uses this too.

/** kit/words.txt as { names: { fr: 'Français' }, lines: { fr: { 'Send feedback': 'Envoyer les retours' } } } */
export function readWords(text) {
  const names = {}, lines = {}; let key = null;
  for (const l of text.split(/\r?\n/)) {
    if (!l.trim()) { key = null; continue; }
    if (key === null && l.startsWith('#')) continue;
    const at = /^@ (\S+) (.+)$/.exec(l), tr = /^([a-z]{2}(?:-[A-Z]{2})?) (.+)$/.exec(l);
    if (key === null && at) { names[at[1]] = at[2]; lines[at[1]] = {}; } else if (key === null) key = l; else if (tr && lines[tr[1]]) lines[tr[1]][key] = tr[2];
    else throw new Error(`kit/words.txt: "${l}" under "${key}" does not start with a language`);
  }
  return { names, lines };
}

/** The languages a review.json asks for: "fr", ["fr", "ja"] (the page takes the one the reader's browser prefers) or "all". */
export const langsOf = (lang, known) => (lang === 'all' ? known : [].concat(lang || [])).filter((l) => l !== 'en');

/** Looks lines up: say(text) gives the translation, or the text as it was. `lines` is one language of readWords(). */
export function makeSay(lines) {
  const kept = new Map(), forms = Object.keys(lines).filter((k) => /\{\d#?\}/.test(k)).sort((a, b) => b.replace(/\{\d#?\}/g, '').length - a.replace(/\{\d#?\}/g, '').length)
    .map((k) => [new RegExp(`^${k.split(/(\{\d#?\})/).map((p) => (/^\{\d#\}$/.test(p) ? '([\\d.,]+)' : /^\{\d\}$/.test(p) ? '(.+?)' : p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))).join('')}$`), lines[k], [...k.matchAll(/\{(\d)#?\}/g)].map((m) => m[1])]);
  const one = (s) => {
    if (Object.hasOwn(lines, s)) return lines[s];
    for (const [re, to, order] of forms) { const m = re.exec(s); if (m) return to.replace(/\{(\d)#?\}/g, (_, n) => { const v = m[order.indexOf(n) + 1]; return Object.hasOwn(lines, v) ? lines[v] : v; }); }
    return null;
  };
  const say = (s) => {
    if (kept.has(s)) return kept.get(s);
    let out = one(s);
    if (out === null && /[.!?:?] ./.test(s)) { // several sentences in one: each by itself
      const each = (p) => { // a sentence as it is, else the two sides of its colon
        const t = one(p); if (t !== null || !p.includes(':')) return t;
        const halves = p.split(/(?<=:) (?=\S)/), got = halves.map((x) => one(x) ?? (x.endsWith(':') && one(x.slice(0, -1)) ? `${one(x.slice(0, -1))}:` : null));
        return got.some((x) => x !== null) ? got.map((x, i) => x ?? halves[i]).join(' ') : null;
      };
      const parts = s.split(/(?<=[.!?]) (?=\S)/), done = parts.map(each);
      if (done.some((d) => d !== null)) out = done.map((d, i) => d ?? parts[i]).reduce((a, b) => a + (/[。？！]$/.test(a) ? '' : ' ') + b);
    }
    if (kept.size > 4000) kept.clear();
    kept.set(s, out ?? s);
    return out ?? s;
  };
  return say;
}

// Runs in the page, ahead of the kit: watches what the kit draws and puts the translation in its place before it is painted.
function boot(makeSay) {
  // A historical view reuses the active page's trusted translator and dictionary.
  document.getElementById('rk-words').translatePage = '(' + boot.toString() + ')(' + makeSay.toString() + ');';
  const all = JSON.parse(document.getElementById('rk-words').textContent), have = Object.keys(all);
  const lang = have.length === 1 ? have[0] : (navigator.languages || [navigator.language]).map((l) => (/^en/i.test(l) ? 'en' : have.find((h) => l.toLowerCase().startsWith(h.toLowerCase())))).find(Boolean);
  if (!lang || lang === 'en') return;
  document.documentElement.lang = lang;
  const say = window.rkSay = makeSay(all[lang]), NO = '.rk-stage,script,style,textarea,pre,code,input,[contenteditable],.rk-mtext,.rk-onote,.rk-dlg,#rk-asleep,[data-verbatim]', ATTR = ['title', 'aria-label', 'placeholder'], INLINE = /^(B|I|EM|STRONG|KBD|CODE|SPAN|A)$/;
  let names = null; // what the options are called is the author's own
  const own = (s) => {
    if (!names) { names = new Set(); try { const c = JSON.parse(document.getElementById('rk-config').textContent); for (const x of [...(c.options || []), ...(c.set?.items || []), ...(c.set?.versions || [])]) for (const v of [x.label, x.name, x.summary]) if (v) names.add(String(v)); names.delete('Before'); names.delete('After'); names.delete('Today'); } catch {} }
    return names.has(s);
  };
  const line = (raw) => { const s = raw.replace(/\s+/g, ' ').trim(); if (s.length < 2 || !/[A-Za-z]/.test(s) || own(s)) return raw; const t = say(s); return t === s ? raw : raw.replace(/^(\s*)[\s\S]*?(\s*)$/, (_, a, b) => a + t + b); };
  const attrs = (e) => { for (const a of ATTR) { const v = e.getAttribute(a); if (v) { const t = line(v); if (t !== v) e.setAttribute(a, t); } } };
  const block = (e) => { // a sentence with bold words or keys inside: the order of the parts can differ
    const kids = [...e.childNodes], inside = kids.filter((k) => k.nodeType === 1);
    if (!inside.length || !inside.every((k) => INLINE.test(k.tagName)) || !kids.some((k) => k.nodeType === 3 && /[A-Za-z]{2}/.test(k.data))) return;
    let n = 0; const s = kids.map((k) => (k.nodeType === 1 ? `‹${++n}›${/[.!?:]$/.test(k.textContent.trim()) ? '\n' : ''}` : k.nodeType === 3 ? k.data : '')).join('').replace(/ *\n */g, '\n').replace(/[^\S\n]+/g, ' ').trim();
    let changed = false;
    const out = s.split(/\n|(?<=[.!?:]) (?=\S)/).filter(Boolean).map((p) => { const ids = [...p.matchAll(/‹(\d+)›/g)].map((m) => m[1]); if (!ids.length) return line(p); let i = 0; const key = p.replace(/‹\d+›/g, () => `‹${++i}›`), t = say(key); if (t !== key) changed = true; return t.replace(/‹(\d+)›/g, (_, j) => `‹${ids[j - 1]}›`); }).reduce((a, b) => a + (/[。？！]$/.test(a) ? '' : ' ') + b);
    if (!changed) return;
    e.replaceChildren(...out.split(/‹(\d+)›/).map((p, i) => (i % 2 ? inside[p - 1] : document.createTextNode(p))));
  };
  const walk = (n) => {
    if (n.nodeType === 3) { const t = line(n.data); if (t !== n.data) n.data = t; return; }
    if (n.nodeType !== 1) return;
    if (n.matches('input,textarea')) return attrs(n);
    if (n.matches(NO)) return;
    attrs(n); block(n);
    for (let c = n.firstChild; c; c = c.nextSibling) walk(c);
  };
  const start = (n) => { const e = n.nodeType === 1 ? n : n.parentElement; if (!e || (e.matches('input,textarea') ? e.parentElement : e)?.closest(NO)) return; walk(n); };
  new MutationObserver((list) => { for (const m of list) if (m.type === 'attributes') { if (!m.target.parentElement?.closest(NO)) attrs(m.target); } else if (m.type === 'characterData') start(m.target); else m.addedNodes.forEach(start); }).observe(document.documentElement, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATTR });
}

/** The same script by itself: an engine's window has its lines in a file (tools/engines.mjs). */
export const speakScript = () => `(${boot})(${makeSay});\n`;
/** The tags that go ahead of the kit. `picked` is { fr: lines, … }, one language or more. */
export const wordsTag = (picked) => (Object.keys(picked).length ? `<script type="application/json" id="rk-words">${JSON.stringify(picked).replace(/</g, '\\u003c')}</script>\n<script>\n(${boot})(${makeSay});\n</script>\n` : '');
