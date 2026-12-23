// Runs one connection on a person's feedback files: the command line and the web page both go through here.
import { allNotes, timedNotes, timedOption, optionLabel, feedbackOf, apartReview, pickedValues } from './notes.mjs';

export const slug = (s) => String(s || 'review').replace(/[^\w-]+/g, '-').replace(/^-+|-+$/g, '');
/**
 * What a connection has to write out: { docs, review, option, label, notes, values, ids }. `docs` are feedback documents, with
 * the review.json among them if there is one. `ids` are the options with timed notes. Throws when there is nothing to write.
 */
export function gather(app, given, { option, all = false } = {}) {
  const { docs: fb, review } = apartReview(given);
  if (!fb.length) throw new Error('this is the review itself: add the feedback file someone sent from it');
  const docs = fb.map(feedbackOf);
  if (app.takes === 'values') return { docs, review, notes: [], ids: [], ...pickedValues(docs, review) };
  if (app.takes !== 'timed') {
    const notes = (app.notes || allNotes)(docs, { all: !!(app.all || all) });
    if (!notes.length) throw new Error('nothing here asks for a change');
    return { docs, review, notes, ids: [], label: '' };
  }
  const { ids, option: guess } = timedOption(docs);
  if (option && !docs.some((x) => x.options?.[option])) throw new Error(`no option "${option}" here; there is ${[...new Set(docs.flatMap((x) => Object.keys(x.options)))].join(', ')}`);
  if (!ids.length) throw new Error('no note here has a time, so there are no markers to make. Notes get one on review pages with a play bar');
  option ||= guess;
  if (!option) throw new Error(`notes on options ${ids.join(', ')}: each is its own cut, so choose one`);
  const notes = timedNotes(docs, option);
  if (!notes.length) throw new Error(`no note on option ${option} has a time; ${ids.join(', ')} ${ids.length > 1 ? 'have' : 'has'}`);
  return { docs, review, notes, ids, option, label: optionLabel(docs, option) };
}
/** The file a connection writes for these feedback documents: { file, text | bytes, count, say }. `ready`: what its own prepare() gave. */
export function exportNotes(app, given, { option, options = {}, ready } = {}) {
  const g = gather(app, given, { option, all: options.all }), d = g.docs[0], timed = app.takes === 'timed', say = [];
  const rest = g.ids.filter((x) => x !== g.option);
  if (rest.length) say.push(`Options ${rest.join(', ')} have notes with a time too: each is a file of its own.`);
  const r = app.write({ ...g, ready, title: `${d.title || d.review}${g.label ? ` ${g.label}` : ''}`,
    options: Object.fromEntries(Object.entries(app.options || {}).map(([k, o]) => [k, options[k] ?? o.value])) });
  return { file: r.file || `${slug(d.review)}-r${d.round}${timed ? `-${slug(g.option)}` : ''}.${app.id}.${app.ext}`, text: r.text, bytes: r.bytes, count: (g.values || g.notes).length, say: [...(r.say || []), ...say] };
}
