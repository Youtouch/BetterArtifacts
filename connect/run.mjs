// Runs one connection on a person's feedback files: the command line and the web page both go through here.
import { allNotes, timedNotes, timedOption, optionLabel, feedbackOf, apartReview, pickedValues, roundOf } from './notes.mjs';
import { peopleSay } from './trackers.mjs';

export const slug = (s) => String(s || '').replace(/[^\p{L}\p{N}_-]+/gu, '-').replace(/^-+|-+$/g, '') || 'review';
/**
 * What a connection has to write out: { docs, review, option, label, notes, values, ids }. `docs` are feedback documents, with
 * the review.json among them if there is one. `ids` are the options with timed notes. Throws when there is nothing to write.
 */
export function gather(app, given, { option, all = false } = {}) {
  const { docs: fb, review } = apartReview(given);
  if (!fb.length) throw new Error('this is the review itself: add the feedback file someone sent from it');
  const docs = app.notes ? fb.map(feedbackOf) : roundOf(fb.map(feedbackOf)); // the trackers group rounds and people themselves
  if (app.takes === 'values') return { docs, review, notes: [], ids: [], ...pickedValues(docs, review) };
  if (app.takes !== 'timed') {
    const notes = (app.notes || allNotes)(docs, { all: !!(app.all || all) }).filter((x) => !app.extra || x.said || x.meaning); // a bare "rejected" is nothing to draw
    if (!notes.length) throw new Error('nothing here asks for a change');
    return { docs, review, notes, ids: [], label: '' };
  }
  const { ids, option: guess } = timedOption(docs);
  if (option && !ids.includes(option) && !docs.some((x) => x.options?.[option])) throw new Error(`no option "${option}" here; there is ${[...new Set(docs.flatMap((x) => Object.keys(x.options)))].join(', ')}`);
  if (!ids.length) throw new Error('no note here has a time, so there are no markers to make. Notes get one on review pages with a play bar');
  option ||= guess;
  if (!option) throw new Error(`notes on options ${ids.join(', ')}: each is its own cut, so choose one`);
  const notes = timedNotes(docs, option);
  if (!notes.length) throw new Error(`no note on option ${option} has a time; ${ids.join(', ')} ${ids.length > 1 ? 'have' : 'has'}`);
  return { docs, review, notes, ids, option, label: optionLabel(docs, option) };
}
// What the person wrote that isn't in the file, and why: a note nobody mentions is a note lost.
function leftOut(g, app, all) {
  const timed = app.takes === 'timed';
  let docs = g.docs;
  try { docs = roundOf(docs); } catch { /* several reviews or rounds, for a tracker */ }
  const rest = docs.flatMap((d) => allNotes([d])), out = [], n = (k, one) => `${k} ${one}${k > 1 ? 's' : ''}`, short = (s) => ((s = s.replace(/\s+/g, ' ').trim()).length > 60 ? `${s.slice(0, 59).trimEnd()}…` : s);
  const settled = rest.filter((x) => x.labels.includes('resolved')).length, open = rest.filter((x) => !x.labels.includes('resolved'));
  const still = timed ? open.filter((x) => !Number.isFinite(x.t) && !x.labels.includes('timing') && (!x.option || x.option === g.option || !g.ids.includes(x.option))) : [];
  if (still.length) out.push(`${n(still.length, 'note')} with no time ${still.length > 1 ? 'are' : 'is'} not in it: ${still.slice(0, 3).map((x) => `"${short(x.said || x.title)}"`).join(', ')}${still.length > 3 ? '…' : ''}`);
  const overall = open.filter((x) => x.ref === 'overall'), likes = open.filter((x) => x.meaning === 'like').length;
  if (!timed && !app.all && !all && (overall.length || likes)) out.push(`Left out, since a tracker holds what to change: ${[likes ? n(likes, 'like') : '', overall.length ? `the overall note${overall.length > 1 ? 's' : ''} (${overall.map((x) => `"${short(x.said)}"`).join(', ')})` : ''].filter(Boolean).join(' and ')}`);
  if (settled && !all) out.push(`${n(settled, 'note')} the team settled ${settled > 1 ? 'are' : 'is'} left out`);
  return out.map((s) => (/[.…]$/.test(s) ? s : `${s}.`));
}
/** The file a connection writes for these feedback documents: { file, text | bytes, count, say }. `ready`: what its own prepare() gave. */
export function exportNotes(app, given, { option, options = {}, ready } = {}) {
  const g = gather(app, given, { option, all: options.all }), d = g.docs[0], timed = app.takes === 'timed', say = [];
  const rest = g.ids.filter((x) => x !== g.option);
  if (rest.length) say.push(`${rest.map((x) => optionLabel(g.docs, x)).join(', ')} ${rest.length > 1 ? 'have' : 'has'} notes with a time too: each option is a file of its own.`);
  if (app.takes !== 'values') say.push(...leftOut(g, app, !!options.all));
  if (app.options?.people) say.push(...peopleSay(g.notes, options.people));
  const r = app.write({ ...g, ready, title: `${d.title || d.review}${g.label ? ` ${g.label}` : ''}`,
    options: Object.fromEntries(Object.entries(app.options || {}).map(([k, o]) => [k, options[k] ?? o.value])) });
  return { file: r.file || `${slug(d.review)}-r${d.round}${timed ? `-${slug(g.option)}` : ''}.${app.id}.${app.ext}`, text: r.text, bytes: r.bytes, count: (g.values || g.notes).length, say: [...(r.say || []), ...say] };
}
