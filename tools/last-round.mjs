// What a note from the round before said. Feedback says only that it isn't settled ("a#2"), which means nothing to somebody
// who reads it in a tracker or on a pull request; the words are in the file `next` kept beside the review.
import { readFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { reviewFor } from './shots.mjs';
import { allNotes, feedbackOf } from '../connect/notes.mjs';

const json = (f) => { try { return existsSync(f) ? JSON.parse(readFileSync(f, 'utf8')) : null; } catch { return null; } };
/** The same document with `said` (the note) and `answer` (what was answered) on each of its lastRound entries, as far as they can be found. */
export function withLast(doc, file) {
  let d;
  try { d = feedbackOf(doc); } catch { return doc; } // a review.json among the files, or something the reader will say more about
  const open = Object.entries(d?.lastRound || {}).filter(([, v]) => v?.ok === false && !v.said);
  if (!open.length || !(d.round > 1)) return doc;
  const page = reviewFor(d, file), dirs = page ? [dirname(page), dirname(dirname(page))] : [dirname(file)], one = (n) => dirs.map((x) => json(join(x, n))).find((x) => x && (x.review === d.review)) || null;
  const was = one(`feedback.r${d.round - 1}.json`), replies = one(`reply.r${d.round - 1}.json`)?.replies || {};
  if (!was) return doc;
  let said = new Map();
  try { said = new Map(allNotes([was], { all: true }).map((n) => [n.ref, n])); } catch { return doc; }
  const lastRound = { ...d.lastRound };
  for (const [k, v] of open) {
    const n = said.get(k) || said.get(k.replace(/#note$/, ':note')), note = /#note$/.test(k) ? was.options?.[k.split('#')[0]]?.note : n?.said || n?.title, r = replies[k], answer = typeof r === 'object' && r ? r.text : r;
    lastRound[k] = { ...v, ...(note ? { said: String(note) } : {}), ...(answer ? { answer: String(answer) } : {}), ...(n?.where ? { where: n.where } : {}) };
  }
  return { ...d, lastRound };
}
