// What the marker files for video editors and sound software share: the words on a marker, and times as frames.
export const COLORS = { dislike: 'Red', change: 'Yellow', like: 'Green', idea: 'Blue' };
/** At most n characters, whole ones (an emoji counts as one and is never split). */
export function cut(s, n) {
  const c = [...String(s ?? '')];
  return c.length > n ? `${c.slice(0, n - 1).join('').trimEnd()}…` : c.join('');
}
const by = (x) => (x.by ? `${x.by}: ` : '');
/** The reference without the name in front ("Sam:b#1" as "b#1"), for a marker that already says who. */
export const refOf = (x) => (x.by && x.ref.startsWith(`${x.by}:`) ? x.ref.slice(x.by.length + 1) : x.ref);
/** One line: who, the words (at most n characters of them), and the reference the reply file uses. */
export const markerLine = (x, n = Infinity) => `${by(x)}${cut(x.title, n)} (${refOf(x)})`;
/** A short name and everything else, for apps whose markers have both. */
export const markerName = (x, n = 60) => cut(`${by(x)}${x.title}`, n);
export const markerNote = (x, gap = '\n') => `${by(x)}${x.title}${gap}${(x.replies || []).map((r) => `${by(r)}${r.said}${gap}`).join('')}${[x.meaning, ...(x.priority ? [`${x.priority} priority`] : []), ...(x.labels || []), refOf(x)].join(', ')}`;
/** Each note's first frame and length in frames. No two start on the same frame: editors keep one marker there, so the second
 * goes one frame later. */
export function onFrames(notes, fps) {
  const used = new Set();
  return notes.map((x) => {
    let frame = Math.max(0, Math.round(x.t * fps));
    const last = x.end > x.t ? Math.round(x.end * fps) : 0;
    while (used.has(frame)) frame++;
    used.add(frame);
    return { x, frame, length: Math.max(0, last - frame) };
  });
}
/** Seconds as people read them, hours only when there are any: 1:02:03.450, 0:07.250 */
export function clock(s) {
  const ms = Math.max(0, Math.round(s * 1000)), p = (n, k = 2) => String(n).padStart(k, '0'), h = Math.floor(ms / 3600000), m = Math.floor(ms / 60000) % 60;
  return `${h ? `${h}:${p(m)}` : m}:${p(Math.floor(ms / 1000) % 60)}.${p(ms % 1000, 3)}`;
}
/** Curly quotes, dashes and the like as the plain characters every program has. */
export const plainMarks = (s) => String(s ?? '').replace(/[‘’‚′]/g, "'").replace(/[“”„″]/g, '"').replace(/[–—−]/g, '-').replace(/…/g, '...').replace(/\u00a0/g, ' ');
