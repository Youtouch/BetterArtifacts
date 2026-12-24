// The choices a page can do without: things to check, a size on paper, and which widths a web page is shown at. No buttons
// here, so Node's tests run it too.
import { WIDTHS } from '../tools/web-page.mjs';
import { replyStatus } from '../tools/rounds.mjs';

/* ---------- things to check ---------- */
const textOf = (x) => (typeof x === 'string' ? x : x?.text || '');
/** The list as someone types it, one to a line. */
export const checksText = (st) => (st.checks || []).map(textOf).join('\n');
/** Back from the typed lines. A check that came back from last round keeps what they said about it. */
export function checksFrom(text, old = []) {
  const had = new Map(old.map((x) => [textOf(x), x]));
  return [...new Set(String(text).split('\n').map((x) => x.replace(/^\s*(?:[-*•]|\[[ x]?\]|\d+[.)])\s+/i, '').trim()).filter(Boolean))].slice(0, 60).map((x) => had.get(x) || x);
}
export function checksSpec(st) {
  if (!st.checks?.length) return {};
  const items = st.checks.map((x) => {
    if (!st.last || !x?.was || !x.id || x.was.reply || x.was.round !== (st.last.spec.round || 1)) return x;
    const r = replyStatus(st.last.replies?.['check#' + x.id]);
    return r.reply ? { ...x, was: { ...x.was, reply: { status: r.status, text: r.reply } } } : x;
  });
  return { checklist: st.mustCheck ? { items, required: true } : items };
}
/** The checks somebody said no to, as notes to answer. */
export const failedChecks = (fb) => (fb.checklist?.items || []).filter((x) => x.verdict === 'fail').map((x) => {
  const merged = fb.status === 'merged', said = String(x.note || '').split(merged ? '\n' : /$^/).filter(Boolean).map((t) => { const m = merged && /^([^:\n]{1,40}): ([\s\S]*)$/.exec(t); return m ? { who: m[1], text: m[2] } : { who: '', text: t }; });
  return { key: `check#${x.id}`, kind: 'check', parts: [{ who: (x.by?.fail || [fb.reviewer || '']).filter(Boolean).join(', '), text: `Not right yet: ${x.text || x.id}` }, ...said] };
});

/* ---------- on paper ---------- */
/** What people have printed: [key, name, width, height, unit, the bleed printers ask for]. */
export const PAPERS = [
  ['card', 'Business card', 85, 55, 'mm', 3], ['a6', 'A6, a postcard', 105, 148, 'mm', 3], ['a5', 'A5, a flyer', 148, 210, 'mm', 3], ['a4', 'A4', 210, 297, 'mm', 3], ['a3', 'A3', 297, 420, 'mm', 3], ['a2', 'A2, a poster', 420, 594, 'mm', 3], ['a1', 'A1, a large poster', 594, 841, 'mm', 3],
  ['uscard', 'US business card', 3.5, 2, 'in', 0.125], ['postcard', 'US postcard, 4 × 6 in', 4, 6, 'in', 0.125], ['letter', 'US Letter', 8.5, 11, 'in', 0.125], ['tabloid', 'US Tabloid, 11 × 17 in', 11, 17, 'in', 0.125], ['p18', 'Poster, 18 × 24 in', 18, 24, 'in', 0.125], ['p24', 'Movie poster, 24 × 36 in', 24, 36, 'in', 0.125],
];
const off = (px, a) => Math.abs(px[0] / px[1] / (a[0] / a[1]) - 1);
/** The pictures that would be printed, by their size in pixels. */
const printed = (st) => (st.set ? (st.set.ask === 'pages' ? st.set.docs.flatMap((d) => d.pages) : []) : st.options.flatMap((o) => o.items)).filter((x) => x.w && x.h).map((x) => [x.w, x.h]);
export const canPrint = (st) => (st.set ? st.set.ask === 'pages' : st.options.length > 0 && st.options.every((o) => o.items.length === 1 && o.items[0].kind === 'picture'));
/** The size on paper for these pictures, turned the way they are: { print, fits, bleed: whether the pictures have one }, or null. */
export function printFor(st) {
  const p = PAPERS.find(([k]) => k === st.paper), all = printed(st);
  if (!p || !canPrint(st) || !all.length) return null;
  const [, , a, b, unit, bleed] = p, wide = all[0][0] > all[0][1], width = wide ? Math.max(a, b) : Math.min(a, b), height = wide ? Math.min(a, b) : Math.max(a, b);
  const cut = [width, height], full = [width + 2 * bleed, height + 2 * bleed], fit = (px) => Math.min(off(px, cut), off(px, full)) < 0.015;
  return { print: { width, height, unit, bleed, safe: bleed }, fits: st.set ? all.some(fit) : all.every(fit), bleed: all.every((px) => off(px, full) <= off(px, cut)) };
}
export const printSpec = (st) => { const p = printFor(st); return p?.fits ? { print: p.print } : {}; };

/* ---------- web pages ---------- */
/** Every width at once: phone, tablet and computer, to switch between. Needs web pages alone, one to an option. */
export const atWidths = (st) => st.at === 'every' && st.options.length > 0 && st.options.every((o) => o.items.length === 1 && o.items[0].kind === 'page' && !o.items[0].paper);
export const widthsSpec = (st) => (atWidths(st) ? { widths: [{ name: 'Computer', width: WIDTHS.computer, height: 800 }, { name: 'Tablet', width: 768, height: 1024 }, { name: 'Phone', width: WIDTHS.phone, height: 844 }] } : {});
