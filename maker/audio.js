// Shared by the offline audio desk and the command line. Only the returned spec goes to reviewers.
import { slug } from './page.js';
import { frameCode, codeFrames, timedNotes, roundOf } from '../connect/notes.mjs';

export const profiles = {
  game: ['Can you hear the cue in the busiest moment?', 'The cue cuts through the mix', 'Repeats and transitions sound natural', 'Direction and distance make sense'],
  music: ['Which mix would you keep, and where would you change the balance?', 'The lead is clear', 'Transitions and tails are clean', 'The balance holds at low volume'],
  film: ['Which mix works best against picture?', 'Dialogue is clear', 'Hits and cuts line up with picture', 'Room tone and tails are continuous'],
  dialogue: ['Which take fits the line?', 'The words and pronunciation are right', 'The performance fits', 'No clicks, clipping or distracting noise'],
};
export function timeline({ fps = 24, start = '00:00:00:00', bpm, beats = 4 }) {
  const rate = ({ 23.976: 24000 / 1001, 29.97: 30000 / 1001, 59.94: 60000 / 1001 })[fps] || +fps;
  const base = Math.round(rate), origin = codeFrames(start, base);
  if (![24, 25, 30, 48, 50, 60, 23.976, 29.97, 59.94].includes(+fps) || !origin ||
      (origin.drop && ![29.97, 59.94].includes(+fps)) || /[;.]/.test(start) !== origin.drop ||
      frameCode(origin.frame, base, origin.drop) !== start) throw Error('Check the frame rate and start timecode. Use HH:MM:SS:FF, or a semicolon for drop-frame.');
  if (bpm != null && (!(bpm > 0 && bpm <= 1000) || !Number.isInteger(beats) || beats < 1 || beats > 64)) throw Error('Check BPM and beats per bar.');
  return t => {
    const pos = bpm ? Math.floor(t * bpm / 60 + 1e-8) : 0;
    return { tc: frameCode(origin.frame + Math.round(t * rate), base, origin.drop), barBeat: bpm ? `${Math.floor(pos / beats) + 1}.${pos % beats + 1}` : '' };
  };
}

export const soundTypes = { wav: 'audio/wav', mp3: 'audio/mpeg', m4a: 'audio/mp4', ogg: 'audio/ogg', flac: 'audio/flac' };
export const videoTypes = { mp4: 'video/mp4', webm: 'video/webm' };
export function mediaType(name, video = false) {
  const ext = String(name).split('.').pop().toLowerCase();
  const table = video ? videoTypes : soundTypes;
  if (!Object.hasOwn(table, ext)) throw Error(`Expected ${Object.keys(table).join(', ')}. Check ${name}.`);
  return table[ext];
}
export async function makeCue(cue, load) {
  const { title, kind = 'game', options, round = 1, blind = false, moments = [], picture } = cue;
  const review = cue.id || slug(title);
  if (!title?.trim() || !/^[\w-]+$/.test(review) || !Number.isInteger(round) || round < 1 || !Object.hasOwn(profiles, kind)) throw Error('Give the cue a title, a valid id, a profile and a positive round number.');
  const [prompt, ...checks] = profiles[kind];
  if (!Array.isArray(options) || options.length < 2 || options.length > 9) throw Error('Choose two to nine mixes or takes for this cue.');
  const stems = Object.keys(options[0].stems || {}), multi = stems.length > 0;
  if (stems.length > 12 || stems.some(k => !k.trim() || k.length > 32)) throw Error('Use up to 12 named stems with short labels.');
  const tracks = multi ? stems : ['Recording'];
  const spec = { format: 'betterartifacts.review/1.3', review, round, title, question: cue.question || prompt, blind: !!blind,
    checklist: cue.checklist ?? checks, loop: 'auto', columns: 1, view: multi || picture ? 'single' : 'side',
    stage: { width: 1000, height: (picture ? 560 : 0) + (multi ? 240 * tracks.length : 420) },
    data: { sounds: {} }, tokens: {}, panels: [], options: [] };
  const pictures = {}, map = { review, round, title, kind, fps: cue.fps, start: cue.start, bpm: cue.bpm, beats: cue.beats, options: {}, tracks: {} };
  const stamp = timeline(map);
  if (picture) {
    const key = 'picture.' + picture.split('.').pop().toLowerCase();
    pictures[key] = await load(picture, mediaType(picture, true));
    spec.panels.push({ video: key, part: 'picture', rows: multi ? 3 : 1 });
  }
  if (multi) spec.data.mixer = {};
  tracks.forEach((label, i) => {
    const use = multi ? 'track' + (i + 1) : 'recording';
    map.tracks[use] = label;
    if (multi) spec.data.mixer[use] = label;
    spec.tokens[use] = 'sound @' + label.replace(/[^\p{L}\p{N} _-]/gu, ' ');
    spec.panels.push({ sound: use, part: use });
  });
  if (moments.length) spec.moments = moments.map(({ t, label }) => {
    if (!Number.isFinite(t) || t < 0 || !label?.trim()) throw Error('Each cue marker needs a nonnegative time in seconds and a label.');
    const { tc, barBeat } = stamp(t);
    return { t, label: label + (barBeat ? ' · ' + barBeat : ' · ' + tc) };
  }).sort((a, b) => a.t - b.t);
  for (const [i, take] of options.entries()) {
    if (!take.label?.trim() || (multi ? take.file || Object.keys(take.stems || {}).length !== stems.length || !stems.every(k => Object.hasOwn(take.stems, k)) : !take.file || take.stems))
      throw Error('Give each take a label and one file, or the same named stems in every mix.');
    const id = i ? String.fromCharCode(96 + i) : 'today', tokens = {};
    for (const [j, track] of tracks.entries()) {
      const name = multi ? take.stems[track] : take.file, key = 'take' + (i + 1) + '-' + (j + 1), use = multi ? 'track' + (j + 1) : 'recording';
      spec.data.sounds[key] = await load(name, mediaType(name));
      tokens[use + '-sound'] = key;
      if (multi) tokens[use + '-gain'] = cue.trim ?? -Math.ceil(20 * Math.log10(stems.length));
    }
    if (multi && (!Number.isFinite(tokens['track1-gain']) || tokens['track1-gain'] < -24 || tokens['track1-gain'] > 0)) throw Error('Stem trim must be between -24 and 0 dB.');
    spec.options.push({ id, label: take.label, summary: take.summary || (multi ? tracks.join(' / ') : 'Take ' + (i + 1)), tokens });
    map.options[id] = { label: take.label, wwise: take.wwise, line: take.line, language: take.language };
  }
  return { spec, pictures, map };
}

// Keep object ids, paths and capture offsets in the designer's copy, never in the review page.
export function cueReport(cues, feedback) {
  const rows = [], groups = new Map();
  for (const d of feedback) {
    if (!d?.options || Array.isArray(d.options)) throw Error('Expected a feedback file.');
    const key = JSON.stringify([d.review, d.round]);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(d);
  }
  for (const doc of [...groups.values()].flatMap(roundOf)) {
    const cue = cues.find(c => c.review === doc.review && c.round === doc.round);
    if (!cue) throw Error('No matching cue and round for ' + doc.review + ' r' + doc.round);
    const stamp = timeline(cue);
    const common = { review: cue.review, round: cue.round, reviewer: doc.reviewer || '', approval: doc.approval || '' };
    if (doc.overall || (doc.approval && !doc.pick)) rows.push({ ...common, ref: 'overall', note: doc.overall || '' });
    for (const item of doc.checklist?.items || []) if (item.verdict === 'fail' || item.note)
      rows.push({ ...common, ref: 'check#' + item.id, note: [item.verdict, item.text, item.note].filter(Boolean).join(' · ') });
    // A vote alone is valid feedback. The kit omits takes with no notes or changes.
    const ids = new Set(Object.keys(doc.options));
    if (doc.pick) ids.add(doc.pick);
    for (const id of ids) {
      const option = doc.options[id] || {};
      const source = Object.hasOwn(cue.options, id) ? id : option.from;
      const take = Object.hasOwn(cue.options, source) && cue.options[source];
      if (!take) throw Error('Unknown take ' + id);
      const trackName = key => Object.hasOwn(cue.tracks || {}, key) ? cue.tracks[key] : key;
      const tweaks = Object.entries(option.tokens || {}).map(([k, change]) => {
        const track = k.replace(/-(gain|rate|sound)$/, '');
        return trackName(track) + k.slice(track.length) + ' ' + (Array.isArray(change) ? change.join(' → ') : String(change));
      }).join(' / ');
      const add = (note, extra = {}) => rows.push({ ...common, option: id, source, tweaks, take: take.label, line: take.line, language: take.language,
        pick: doc.pick === id, stars: option.rating, note, ...extra });
      const notes = timedNotes([doc], id);
      for (const n of notes) {
        const mark = option.marks?.find(m => id + '#' + m.n === n.ref);
        add(n.title, { track: (mark?.on || []).map(trackName).join(' / '), meaning: n.meaning,
          ref: n.ref, reviewer: n.by, priority: n.priority, tags: n.labels.join(', '), seconds: n.t, ...stamp(n.t),
          end: n.end, endTc: n.end != null ? stamp(n.end).tc : '', replies: n.replies?.map(r => r.by + ' · ' + r.said).join(' / ') });
      }
      for (const m of option.marks || []) if (!m.resolved && m.t == null && !m.span) add(m.label || m.meaning, { ref: id + '#' + m.n, priority: m.priority });
      if (option.note || doc.pick === id || option.rating || tweaks) add(option.note || '', { ref: id });
    }
  }
  return rows;
}

// A low rating or a preference for a different performance is not a request to re-record.
export function retakes(rows) {
  return rows.filter(row => /(?:^|,)\s*#?(?:retake|adr|pickup)\s*(?:,|$)/i.test(row.tags || '') ||
    /(?:^|\s)#(?:retake|adr|pickup)\b/i.test(row.note || ''));
}

export function cueCsv(rows) {
  const keys = 'review round option source take line language reviewer pick approval stars ref tc endTc seconds end barBeat track meaning priority tags note replies tweaks'.split(' ');
  const quote = v => {
    const s = String(v ?? '');
    return '"' + (/^\s*[=+@-]/.test(s) ? "'" : '') + s.replace(/"/g, '""') + '"';
  };
  return [keys.join(','), ...rows.map(r => keys.map(k => quote(r[k])).join(','))].join('\r\n') + '\r\n';
}
