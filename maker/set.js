// Many pictures in one review: a folder to choose from, or every screen before and after. What the page maker keeps about
// them, the review.json it becomes ("set"), and what people said about each picture. No file reading and no buttons here.

/* st.set: { ask: 'choose' | 'changes' | 'pages', limit, pics: [pic], old: [pic], docs }
 * `docs` is for a document in one or more versions: [{ id, label, pages: [pic] }].
 *
 * A pic is one picture: { name, file, w, h, sum }. `name` is its path as it was dropped ("menu/start.png"): it comes back with
 * the feedback. `pics` are the ones to choose from, or the ones after the change; `old` the ones before it. `sum` tells two
 * files with the same bytes. */
const natural = (a, b) => String(a).localeCompare(String(b), 'en', { numeric: true, sensitivity: 'base' });
const base = (p) => String(p).split('/').pop();
export const sayName = (p) => base(p).replace(/\.[a-z0-9]+$/i, '');
const groupOf = (p) => { const d = String(p).split('/').slice(0, -1); return d.length ? d.map((x) => x.replace(/[-_]+/g, ' ')).join(' / ') : ''; };
/** Paths without the folders they all share: "shoot/day 1/a.jpg" and "shoot/day 2/b.jpg" are "day 1/a.jpg" and "day 2/b.jpg". */
export function withoutRoot(paths) {
  const all = paths.map((p) => String(p).split('/'));
  while (all.length && all.every((w) => w.length > 1 && w[0] === all[0][0])) all.forEach((w) => w.shift());
  return all.map((w) => w.join('/'));
}
const SIDE = { old: /^(before|old|baseline|reference|expected|previous|current|today)$/i, now: /^(after|new|actual|proposed|updated|next)$/i };
/** Which side of a change a file is on, when its folder or the end of its name says so: { side: 'old' | 'now' | '', name }. */
export function sideOf(path) {
  const dirs = path.split('/'), file = dirs.pop();
  for (const [side, re] of Object.entries(SIDE)) {
    const i = dirs.findIndex((d) => re.test(d));
    if (i >= 0) return { side, name: [...dirs.filter((_, j) => j !== i), file].join('/') };
    const m = /^(.+?)[\s._-]+([a-z]+)(\.[a-z0-9]+)$/i.exec(file);
    if (m && re.test(m[2])) return { side, name: [...dirs, m[1] + m[3]].join('/') };
  }
  return { side: '', name: path };
}
/** Adds pictures, in the order a person counts. One that has the name of an earlier one takes its place. */
export function addPics(list, more) {
  const by = new Map(list.map((p) => [p.name, p]));
  for (const p of more) by.set(p.name, p);
  return [...by.values()].sort((a, b) => natural(a.name, b.name));
}
const plain = (n) => n.toLowerCase().replace(/\.[a-z0-9]+$/, '');
/** Before and after, side by side: [{ name, old, now }] for what differs, and how many are the same. */
export function pairs(set) {
  const now = new Map(set.pics.map((p) => [plain(p.name), p])), old = new Map(set.old.map((p) => [plain(p.name), p])), out = [];
  let same = set.same0 || 0;
  // two pictures in all with names that don't match are still a pair
  if (set.pics.length === 1 && set.old.length === 1 && !old.has(plain(set.pics[0].name))) return { list: [{ name: set.pics[0].name, old: set.old[0], now: set.pics[0] }], same };
  for (const k of [...new Set([...old.keys(), ...now.keys()])].sort(natural)) {
    const a = old.get(k), b = now.get(k);
    if (a && b && a.sum && a.sum === b.sum) { same++; continue; }
    out.push({ name: (b || a).name, ...(a ? { old: a } : {}), ...(b ? { now: b } : {}) });
  }
  return { list: out, same };
}
const LETTER = (i) => 'abcdefghijklmnopqrstuvwxyz'[i] || `v${i + 1}`;
/** Puts a document in: a new version, or the new pages of the one with that name. */
export function addDoc(set, label, pages) {
  const words = (s) => s.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((w) => w && !/^(v?\d+|new|final|version)$/.test(w)), mine = new Set(words(label)); // "leaflet calm v2" is the next "Calm"
  const like = set.docs.filter((d) => { const w = words(d.label); return w.length && w.every((x) => mine.has(x)); }), same = set.docs.find((d) => d.label === label) || (like.length === 1 ? like[0] : null);
  if (same) { same.pages = pages; return same; }
  let i = 0; while (set.docs.some((d) => d.id === LETTER(i))) i++;
  const doc = { id: LETTER(i), label, pages }; set.docs.push(doc);
  return doc;
}
export const docOptions = (set) => set.docs.map((d) => ({ id: d.id, label: d.label || 'The document', summary: d.summary || '' }));
export const picsOf = (set) => (set.ask === 'pages' ? set.docs.flatMap((d) => d.pages) : set.ask === 'changes' ? pairs(set).list.flatMap((x) => [x.old, x.now].filter(Boolean)) : set.pics);
export const countOf = (set) => (set.ask === 'pages' ? Math.max(0, ...set.docs.map((d) => d.pages.length)) : set.ask === 'changes' ? pairs(set).list.length : set.pics.length);
const idOf = (name) => { let n = 5381; for (const c of name) n = ((n * 33) ^ c.codePointAt(0)) >>> 0; return `${sayName(name).normalize('NFKD').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 28) || 'p'}-${n.toString(36).slice(-4)}`; };
export const setTitle = (set) => (set.ask === 'pages' ? (set.docs.length === 1 ? set.docs[0].label : `${set.docs.length} versions`) : set.ask === 'changes' ? 'What changed' : `${countOf(set)} pictures`);
export const setQuestion = (set) => (set.ask === 'pages' ? (set.docs.length > 1 ? 'Which version works best, and what would you change?' : 'What would you change on each page?') : set.ask === 'changes' ? 'Are these changes right?' : set.limit ? `Which ${set.limit} should we keep?` : 'Which ones should we keep?');
/** The "set" of the review.json. */
export function setOf(set) {
  const size = (p) => (p.w && p.h ? [p.w, p.h] : null), head = (name) => { const g = groupOf(name); return { id: idOf(name), file: name, label: sayName(name), ...(g ? { group: g } : {}) }; };
  if (set.ask === 'pages') return { ask: 'pages', items: Array.from({ length: countOf(set) }, (_, i) => { const has = set.docs.filter((d) => d.pages[i]); return { id: `page-${i + 1}`, file: `Page ${i + 1}`, label: `Page ${i + 1}`, images: Object.fromEntries(has.map((d) => [d.id, d.pages[i].file])), sizes: Object.fromEntries(has.filter((d) => size(d.pages[i])).map((d) => [d.id, size(d.pages[i])])) }; }) };
  if (set.ask !== 'changes') return { ask: 'choose', ...(+set.limit ? { limit: +set.limit } : {}), items: set.pics.map((p) => ({ ...head(p.name), image: p.file, ...(size(p) ? { size: size(p) } : {}) })) };
  const { list, same } = pairs(set);
  return { ask: 'changes', ...(same ? { same } : {}), items: list.map(({ name, old, now }) => ({ ...head(name), ...(old ? { before: old.file } : {}), ...(now ? { after: now.file } : {}),
    sizes: { ...(old && size(old) ? { today: size(old) } : {}), ...(now && size(now) ? { a: size(now) } : {}) }, ...(old && now ? {} : { note: old ? 'Gone: only there before' : 'New: only there after' }) })) };
}
/** Back from a page's "set" to the pictures. */
export function fromSet(set, options = []) {
  if (set.ask === 'pages') return { ask: 'pages', limit: '', old: [], pics: [], docs: options.map((o) => ({ id: String(o.id), label: o.label || '', ...(o.summary ? { summary: o.summary } : {}), pages: (set.items || []).filter((x) => x.images?.[o.id]).map((x) => ({ name: x.file, file: x.images[o.id], ...(x.sizes?.[o.id] ? { w: x.sizes[o.id][0], h: x.sizes[o.id][1] } : {}) })) })) };
  const pic = (name, file, z) => ({ name, file, ...(z ? { w: z[0], h: z[1] } : {}) }), list = set.items || [];
  if (set.ask !== 'changes') return { ask: 'choose', limit: set.limit ? String(set.limit) : '', old: [], pics: list.map((x) => pic(x.file, x.image, x.size)) };
  return { ask: 'changes', limit: '', ...(set.same ? { same0: set.same } : {}), old: list.filter((x) => x.before).map((x) => pic(x.file, x.before, x.sizes?.today)), pics: list.filter((x) => x.after).map((x) => pic(x.file, x.after, x.sizes?.a)) };
}

/* ---------- what they said ---------- */
export const VERDICTS = { choose: [['keep', 'Keep'], ['maybe', 'Maybe'], ['no', 'No']], changes: [['accept', 'Accepted'], ['reject', 'Rejected']], pages: [] };
/** Each picture with what was said about it: [{ name, file, verdict, by, split, notes, marks }]. verdict: what everyone who said something agrees on. */
export function saidOn(fb, spec) {
  const said = new Map((fb.set?.items || []).flatMap((x) => [[x.id, x], [x.file, x]])), marks = new Map();
  for (const [opt, f] of Object.entries(fb.options || {})) for (const m of f.marks || []) if (m.screen) { if (!marks.has(m.screen)) marks.set(m.screen, []); marks.get(m.screen).push({ key: `${opt}#${m.n}`, opt, n: m.n, meaning: m.meaning || '', text: m.label || '', who: m.by || (fb.status === 'merged' ? '' : fb.reviewer) || '', ...(Array.isArray(m.at) ? { at: m.at } : {}) }); }
  const items = (Array.isArray(spec.set) ? spec.set : spec.set.items).map((x) => { const it = typeof x === 'string' ? { image: x } : x, file = it.file || base(it.image || it.after || it.before || Object.values(it.images || {})[0] || ''); return { ...it, file, id: it.id || said.get(file)?.id || file }; });
  for (const id of marks.keys()) if (!items.some((x) => x.id === id)) items.push({ id, file: said.get(id)?.file || id }); // a page of someone else's names its pictures its own way
  return items.map((it) => {
    const x = said.get(it.id) || {}, by = x.by || (x.verdict ? { [x.verdict]: [fb.reviewer || ''] } : {}), kinds = Object.keys(by);
    const notes = String(x.note || '').split(fb.status === 'merged' ? /\n(?=[^:\n]{1,40}: )/ : /$^/).filter(Boolean).map((t) => { const m = fb.status === 'merged' && /^([^:\n]{1,40}): ([\s\S]*)$/.exec(t); return m ? { who: m[1], text: m[2] } : { who: fb.reviewer || '', text: t }; });
    return { id: it.id, name: it.file, file: it.after || it.image || it.before || Object.values(it.images || {})[0], by, split: kinds.length > 1, verdict: kinds.length === 1 ? kinds[0] : '', notes, marks: marks.get(it.id) || [] };
  });
}
/** The pages someone wrote on, one row per page and version: { id, name, file, notes, marks }. */
export function notedPages(said, spec) {
  const opts = spec.options || [], items = new Map((spec.set?.items || []).map((x) => [x.id, x]));
  return said.flatMap((x) => {
    const on = opts.filter((o) => x.marks.some((m) => m.opt === String(o.id))), row = (o, notes, marks) => ({ id: `${x.id} ${o?.id || ''}`, name: opts.length > 1 && o ? `${x.name}, ${o.label}` : x.name, file: items.get(x.id)?.images?.[o?.id] || x.file, notes, marks });
    const rows = on.map((o) => row(o, [], x.marks.filter((m) => m.opt === String(o.id))));
    if (x.notes.length) { if (rows.length === 1) rows[0].notes = x.notes; else rows.unshift(row(null, x.notes, [])); }
    return rows;
  });
}
/** One line for the top: "Sam kept 12 of 62", "Everyone keeps 8 of 62, and 5 are not agreed". */
export function saidLine(list, ask, who) {
  if (ask === 'pages') {
    const on = list.filter((x) => x.notes.length || x.marks.length), n = on.reduce((a, x) => a + x.notes.length + x.marks.length, 0), by = who.length === 1 ? who[0] || 'They' : `${who.length} people`;
    return n ? `${by} left ${n === 1 ? 'one note' : `${n} notes`} on ${on.length} of ${list.length} pages.` : `${by} left no notes on the pages.`;
  }
  const first = VERDICTS[ask][0][0], yes = list.filter((x) => x.verdict === first).length, split = list.filter((x) => x.split).length, open = list.filter((x) => !x.verdict && !x.split).length, n = list.length;
  const verb = ask === 'changes' ? 'accepted' : 'kept', lead = who.length === 1 ? `${who[0] || 'They'} ${verb} ${yes === n ? `all ${n}` : `${yes} of ${n}`}` : split || open ? `${yes} of ${n} ${verb} by everyone who looked` : `Everyone ${verb} ${yes === n ? `all ${n}` : `${yes} of ${n}`}`;
  return `${lead}${split ? `, ${split} not agreed` : ''}${open ? `, ${open} not decided` : ''}.`;
}
