// A review of pictures or animations made from another app's file: the review.json and what every one of them needs.

// every script's letters stay: with only a to z, 走る and 跳ぶ were the same review, and one page opened with the other's notes
export const slug = (s) => String(s || '').normalize('NFKD').replace(/[\u0300-\u036f]+/g, '').normalize('NFC').replace(/[^\p{L}\p{N}_-]+/gu, '-').replace(/^-+|-+$/g, '').toLowerCase() || 'review';
export const baseName = (f) => String(f).replace(/^.*[\\/]/, '').replace(/\.[^.]*$/, '');
/** The first is Today, the others a, b, c… Twenty-seven fit. */
export const optionIds = (n) => { if (n > 27) throw new Error(`${n} is more than one page can compare: choose up to 27`); return ['today', ...'abcdefghijklmnopqrstuvwxyz'].slice(0, n); };
/** Names people can tell apart: a second "Idle" is "Idle (2)". */
export const unlike = (names) => { const seen = new Map(); return names.map((n) => { n = String(n).trim() || 'Version'; const k = (seen.get(n) || 0) + 1; seen.set(n, k); return k > 1 ? `${n} (${k})` : n; }); };

/** review.json for pictures that each fill the page: shots are { label, file, summary }. */
export function pictureReview({ title, question, shots, width, height }) {
  const ids = optionIds(shots.length);
  return {
    format: 'betterartifacts.review/1.0', review: slug(title), round: 1, title, question: question || (shots.length > 1 ? 'Which one, and why?' : 'What should change?'),
    view: shots.length > 1 ? 'grid' : 'single', stage: { width, height },
    panels: [{ image: shots[0].file, part: 'picture' }], // for readers of the format; the page shows each option's own media
    options: shots.map((s, i) => ({ id: ids[i], label: s.label, summary: s.summary || '', media: { type: 'image', src: s.file } })),
  };
}
