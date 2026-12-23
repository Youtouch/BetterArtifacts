// The notes on an option as layers over its picture: a group for each person, a layer for each note with what they drew, its
// number and its words. Used by to/psd.mjs; the drawing follows the page's own marks (markSvg in kit/review-kit.js).
import { strokeFont, wrap, ellipse, rgb, paint } from './draw.mjs';

export const MARK_RGB = { dislike: [255, 59, 48], change: [255, 176, 32], like: [52, 199, 89], idea: [45, 156, 255] };
const TAG = { dislike: 'red', change: 'orange', like: 'green', idea: 'blue' }, WHITE = [255, 255, 255], DARK = [0, 0, 0];
const words = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();
const fin = (...v) => v.every(Number.isFinite);

/** Which version of a set's pictures its notes are on, when they don't say. */
const mainOf = (doc) => (doc.set.ask === 'choose' ? 'set' : doc.set.ask === 'changes' ? 'a' : doc.pick || 'today');
/** One key for a picture of a set in one of its versions. */
export const pictureKey = (item, opt) => (opt === 'set' ? item : `${item}-${opt}`);
/** The stage the page draws a picture of a set on: its own shape, 800 to 1600 wide (itemStage in kit/review-kit.js). */
export const pictureStage = (w, h) => { const W = Math.min(1600, Math.max(800, w)); return [Math.round(W), Math.max(1, Math.round((h * W) / w))]; };
/** A review of many pictures as one where each picture is an option of its own, which is how its notes are drawn. */
export function picturesApart(doc) {
  if (!Array.isArray(doc.set?.items)) return doc;
  const files = new Map(doc.set.items.map((x) => [x.id, x.file || x.id])), names = { today: 'before', a: 'after' }, options = {}, state = [];
  const at = (item, opt) => (options[pictureKey(item, opt)] ||= { label: `${files.get(item) || item}${opt === 'set' ? '' : ` (${doc.set.ask === 'changes' ? names[opt] || opt : doc.options[opt]?.label || opt})`}`, marks: [], item, version: opt });
  for (const [opt, f] of Object.entries(doc.options || {})) for (const m of f.marks || []) {
    if (!m.screen) continue;
    const o = at(m.screen, opt), z = m.px && m.at?.[0] > 0 && m.at[1] > 0 && m.px[0] > 0 && m.px[1] > 0 ? [m.px[0] / m.at[0], m.px[1] / m.at[1]] : null;
    if (z) o.stage ||= pictureStage(...z);
    o.marks.push({ ...m, ref: `${opt}#${m.n}`, screen: undefined });
    const own = (doc.state?.marks || []).find((x) => x && x.id != null && x.id === m.id && x.opt === opt);
    if (own) state.push({ ...own, opt: pictureKey(m.screen, opt) });
  }
  for (const x of doc.set.items) if (x.note) at(x.id, mainOf(doc)).note = x.verdict === 'reject' && !doc.reviewers ? `Rejected: ${x.note}` : x.note;
  return { ...doc, options, state: { marks: state } };
}
/** The marks of one person's file on one option, with what was really drawn where the file still has the page's session, or a pin at the spot. */
export function drawnMarks(doc, id) {
  const [W, H] = doc.options?.[id]?.stage || doc.stage || [1280, 720], own = Array.isArray(doc.state?.marks) ? doc.state.marks : [], out = [];
  const add = (opt, copy) => { for (const m of doc.options?.[opt]?.marks || []) {
    if (m.resolved || (copy && !m.also?.options?.includes(id))) continue;
    const g = own.find((x) => x && x.opt === opt && x.id != null && x.id === m.id && x.kind === (m.kind === 'loop' ? 'pen' : m.kind));
    const ok = g && (g.kind === 'pen' ? Array.isArray(g.pts) && g.pts.length && g.pts.every((p) => Array.isArray(p) && fin(p[0], p[1])) : g.kind === 'arrow' ? fin(g.x1, g.y1, g.x2, g.y2) : ['pin', 'text'].includes(g.kind) ? fin(g.x, g.y) : fin(g.x, g.y, g.w, g.h));
    const at = Array.isArray(m.at) && fin(+m.at[0], +m.at[1]) ? [m.at[0] * W, m.at[1] * H] : null;
    const shape = m.kind === 'span' ? { kind: 'words' } : ok ? { ...g } : at ? { kind: 'pin', x: at[0], y: at[1] } : { kind: 'words' };
    out.push({ ...shape, n: copy ? `${opt}${m.n}` : `${m.n}`, ref: m.ref || `${opt}#${m.n}`, by: m.by || doc.reviewer || '', meaning: m.meaning, color: ok ? g.color : '', said: String(m.label || '').trim(), t: m.t, span: m.span, screen: m.screen, on: m.on, voice: !!m.voice, replies: m.thread || [] });
  } };
  add(id, false);
  for (const o of Object.keys(doc.options || {})) if (o !== id) add(o, true);
  return out;
}
/** Everyone's notes on one option: [{ name, marks }], the words that have no spot (on the option, on the round) as marks of kind "words". */
export function notesByPerson(docs, id, { overall = true } = {}) {
  const people = new Map(), of = (name) => people.get(name) || people.set(name, []).get(name);
  for (const d of docs) {
    // several files each count from 1: S1 and L1 are Sam's and Lee's, as on the page
    const who = docs.length > 1 && d.reviewer ? [...words(d.reviewer)][0].toUpperCase() : '';
    for (const m of drawnMarks(d, id)) of(m.by).push({ ...m, n: who + m.n });
    const f = d.options?.[id] || {};
    for (const [text, what] of [[f.note, 'Note'], ...(overall ? [[d.overall, 'Overall']] : [])]) {
      let by = d.reviewer || '';
      for (const line of d.reviewers ? String(text || '').split('\n') : [String(text || '')]) {
        const name = (d.reviewers || []).find((n) => line.startsWith(`${n}: `)), said = (name ? line.slice(name.length + 2) : line).trim();
        by = name || by; // the lines after a name are the same person's
        if (said) of(by).push({ kind: 'words', n: '', what, by, said, meaning: '' });
      }
    }
  }
  return [...people].map(([name, marks]) => ({ name: words(name) || 'Notes', marks })).filter((p) => p.marks.length);
}
export const layerName = (m) => {
  const when = Array.isArray(m.span) ? ` at ${m.span[0]}-${m.span[1]} s` : Number.isFinite(m.t) ? ` at ${m.t} s` : '';
  const kinds = { pen: 'stroke', cross: 'cross out', words: 'note' };
  return `${m.n ? `${m.n} ` : ''}${m.what || m.meaning || 'note'}${when}${m.screen ? ` on ${m.screen}` : ''}: ${words(m.said) || (m.voice ? 'spoken note, listen to it on the page' : `${kinds[m.kind] || m.kind}${m.on?.length ? ` on ${m.on.join(', ')}` : ''}`)}${(m.replies || []).map((r) => ` / ${words(r.by)}: ${words(r.text)}`).join('')}`;
};

/**
 * Those notes as groups of layers, bottom to top, for a picture W by H. `map` takes a spot on the page's stage to one on the
 * picture, `scale` its lengths. `font` writes the words: strokeFont, or the browser's own for any language.
 */
export function noteGroups(people, { W, H, map, scale, font = strokeFont, text = true }) {
  const u = Math.max(W, H) / 1280, size = 15 * u, line = Math.max(0.5, 2 * u), small = size < 7; // on a tiny picture words can't be read: they stay in the names
  const placed = [], edge = { r: 2 * u, color: DARK, a: 0.75 }, unsaid = new Set();
  const free = (b) => !placed.some((p) => b[0] < p[2] && b[2] > p[0] && b[1] < p[3] && b[3] > p[1]);
  const write = (...a) => font.paint(...a);
  const head = (m, x, y, r, color) => [{ lines: [[[x, y]]], r, color }, ...(small ? [] : ((sz) => write(m.n, x - font.wide(m.n, sz) / 2, y + sz * 0.36, sz, WHITE))((m.n.length > 2 ? 10 : 13) * u))];
  let row = 14 * u;
  if (!small) for (const { marks } of people) for (const m of marks) if (m.kind === 'pin') { const [x, y] = map(m.x, m.y), r = 13 * u, up = y > r * 2.8 ? 1 : -1, c = y - r * 1.75 * up; placed.push([x - r, Math.min(c - r, y), x + r, Math.max(c + r, y)]); } // no words over a pin
  const made = people.map(({ name, marks }) => ({ name, marks: marks.map((m) => {
    const color = rgb(m.color, MARK_RGB[m.meaning] || [142, 142, 147]), P = (x, y) => map(x, y), sz = 15 * u;
    const can = font.can(m.said), lines = text && !small && m.said && can ? wrap(font, m.said, size, m.kind === 'words' ? W * 0.45 : Math.max(W * 0.22, 230 * u), 10) : [];
    if (text && m.said && !can) unsaid.add(m.ref || m.what);
    let shapes = [], at = null; // at: where the number is and the words start
    if (m.kind === 'words') {
      if (!lines.length && !m.n) return { m, shapes };
      const lead = m.n ? 26 * u : 0, say = lines.length ? lines : ['(in the layer\'s name)'], wide = Math.max(...say.map((l) => font.wide(l, size))), hh = say.length * size * 1.35 + 10 * u, x = 14 * u, y = row;
      row += hh + 8 * u;
      const pad = 4 * u, box = [[x + pad, y + pad], [x + lead + wide + 20 * u - pad, y + pad], [x + lead + wide + 20 * u - pad, y + hh - pad], [x + pad, y + hh - pad]];
      shapes = small ? [] : [{ fill: box, r: pad + 1.5 * u, color }, { fill: box, r: pad, color: [20, 23, 28] }, ...(m.n ? head(m, x + 16 * u, y + hh / 2, 10 * u, color) : []), ...say.flatMap((l, i) => write(l, x + 10 * u + lead, y + 5 * u + (i + 0.95) * size * 1.35 - size * 0.2, size, WHITE))];
      return { m, shapes, foot: y + hh };
    }
    if (m.kind === 'pin') {
      const [x, y] = P(m.x, m.y), r = small ? Math.max(1.5, 5 * u) : 13 * u, up = y > r * 2.8 ? 1 : -1, cy = y - r * 1.75 * up, tip = [[x, y], [x - r * 0.86, cy + r * 0.5 * up], [x + r * 0.86, cy + r * 0.5 * up]];
      shapes = small ? [{ lines: [[[x, y]]], r: r + 1, color: WHITE }, { lines: [[[x, y]]], r, color }] : [{ fill: tip, r: 1.5 * u, color: WHITE }, { lines: [[[x, cy]]], r: r + 1.5 * u, color: WHITE }, { fill: tip, r: 0, color }, ...head(m, x, cy, r, color)];
      at = [x, cy, r];
    } else if (m.kind === 'text') {
      const [x, y] = P(m.x, m.y), z = Math.max(8 * u, 22 * u * (m.size || 1)), say = can ? wrap(font, m.said, z, W - Math.max(x, 0) - 8 * u > z * 6 ? W - x - 8 * u : W * 0.6, 6) : [];
      shapes = small ? [] : say.flatMap((l, i) => write(l, x, y + i * z * 1.3, z, color, { r: 2.5 * u, color: WHITE }, true));
      if (!small) shapes.push(...head(m, x - 14 * u, y - z * 0.35, 11 * u, color));
      return { m, shapes };
    } else {
      let l = [], tag;
      if (m.kind === 'pen') { const cut = [0, ...(Array.isArray(m.cuts) ? m.cuts : []), m.pts.length]; l = cut.slice(1).map((b, i) => m.pts.slice(cut[i], b).map((p) => P(p[0], p[1]))).filter((r) => r.length); tag = l[0][0]; }
      else if (m.kind === 'arrow') {
        const a = P(m.x1, m.y1), b = P(m.x2, m.y2), g = Math.atan2(b[1] - a[1], b[0] - a[0]), L = Math.min(22 * u, Math.hypot(b[0] - a[0], b[1] - a[1]) * 0.6), side = (d) => [b[0] - L * Math.cos(g + d), b[1] - L * Math.sin(g + d)];
        l = [[a, b], [side(-0.45), b, side(0.45)]]; tag = a;
      } else {
        const [x, y] = P(m.x, m.y), w = m.w * scale, h = m.h * scale;
        if (m.kind === 'circle') { l = [ellipse(x + w / 2, y + h / 2, w / 2, h / 2)]; tag = [x + w * 0.85, y + h * 0.1]; }
        else if (m.kind === 'cross') { l = [[[x, y], [x + w, y + h]], [[x + w, y], [x, y + h]]]; tag = [x + w, y]; }
        else { l = [[[x, y], [x + w, y], [x + w, y + h], [x, y + h], [x, y]]]; tag = [x + w, y]; }
      }
      shapes = [{ lines: l, r: line, color }];
      if (!small) shapes.push(...head(m, tag[0], tag[1], 11 * u, color));
      at = [tag[0], tag[1], 11 * u];
    }
    if (lines.length) { // to the right of the number, or the left near the edge, and further down when something is there
      const wide = Math.max(...lines.map((l) => font.wide(l, size))), tall = lines.length * size * 1.3, right = at[0] + at[2] + 7 * u, left = at[0] - at[2] - 7 * u - wide;
      const xs = (right + wide <= W - 4 * u ? [right, ...(left >= 4 * u ? [left] : [])] : left >= 4 * u ? [left] : [Math.max(4 * u, W - wide - 6 * u)]), y0 = Math.max(4 * u, Math.min(H - tall - 4 * u, at[1] - size * 0.65));
      let spot = [xs[0], y0];
      out: for (let i = 0; i < 40; i++) for (const x of xs) { const y = y0 + (i % 2 ? -1 : 1) * Math.ceil(i / 2) * size * 0.7; if (y < 2 * u || y + tall > H - 2 * u) continue; if (free([x, y, x + wide, y + tall])) { spot = [x, y]; break out; } }
      const [x, y] = spot;
      placed.push([x - 3 * u, y - 2 * u, x + wide + 3 * u, y + tall + 2 * u]);
      if (Math.abs(y - y0) > size * 1.2) shapes.unshift({ lines: [[[at[0], at[1]], [x === right ? x - 3 * u : x === left ? x + wide + 3 * u : x, y + size * 0.6]]], r: Math.max(0.5, 0.7 * u), color: WHITE, a: 0.8 });
      shapes.push(...lines.flatMap((l, i) => write(l, x, y + size + i * size * 1.3, size, WHITE, edge)));
    }
    return { m, shapes };
  }) }));
  // words with no spot would cover a small picture: when they pass half its height they start hidden
  const groups = made.map(({ name, marks }) => ({ name, children: marks.map(({ m, shapes, foot }) => ({ ...(paint(shapes, W, H) || { x: 0, y: 0, width: 0, height: 0, data: new Uint8ClampedArray(0) }), name: layerName(m), hidden: foot > H / 2, color: TAG[m.meaning] || 'gray' })).reverse(), open: true }));
  return { groups: groups.reverse(), unsaid: [...unsaid], small };
}
