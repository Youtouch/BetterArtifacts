import { cut, markerLine, plainMarks, clock } from '../timeline.mjs';

// A Standard MIDI File (format 1): the tempo and the markers (meta event 6) in the first track. Programs place markers by bar and
// beat, so the file is counted at the session's own tempo: the times are then right whether or not the program takes the tempo too.
// A second track holds two pitch wheel events at rest, because some programs skip a file with no MIDI in it, markers and all
// (https://discourse.ardour.org/t/midi-markers-not-importing/109550). It makes no sound.
const PPQ = 960;
const vlq = (n) => { const b = [n & 127]; while (n >= 128) { n = Math.floor(n / 128); b.unshift((n & 127) | 128); } return b; };
const u32 = (n) => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];
function track(events, last) { // [tick, ...bytes], in order
  const out = [];
  let was = 0;
  for (const [tick, ...bytes] of [...events, [last, 0xff, 0x2f, 0]]) { out.push(...vlq(tick - was), ...bytes); was = tick; }
  return [0x4d, 0x54, 0x72, 0x6b, ...u32(out.length), ...out];
}
export default {
  id: 'midi', guide: 'sound', name: 'Pro Tools, Logic, Cubase, Studio One', group: 'Sound', ext: 'mid', takes: 'timed',
  what: 'Notes as markers, in a MIDI file these programs read. It makes no sound.',
  how: [
    "Set the tempo here to your session's own first, or the markers land in the wrong places.",
    'Pro Tools: File > Import > MIDI, into a session with no markers yet.',
    'Logic Pro: File > Open makes a project with the markers.',
    'Cubase and Nuendo: turn on Import Markers in Preferences > MIDI > MIDI File, then File > Import > MIDI File.',
    'Studio One: open the file as a new song, then bring the markers over with Song > Import Song Data.',
  ],
  options: { bpm: { label: 'Session tempo', value: 120, help: 'beats a minute; most programs start at 120' } },
  write({ notes, title, options }) {
    const bpm = +options.bpm, say = [];
    if (!(bpm >= 10 && bpm <= 960)) throw new Error(`tempo ${options.bpm}: beats a minute, like 120`);
    const us = Math.round(6e7 / bpm), tick = (s) => Math.max(0, Math.round((s * 1e6 * PPQ) / us)), utf8 = new TextEncoder();
    const meta = (type, s) => { const b = [...utf8.encode(s)]; return [0xff, type, ...vlq(b.length), ...b]; };
    const lines = notes.map((x) => plainMarks(markerLine(x.end > x.t ? { ...x, title: `${cut(x.title, 180)} [to ${clock(x.end)}]` } : x, 200)));
    // The file goes on a bar past the last marker: one at the very end can be dropped
    const last = tick(Math.max(...notes.map((x) => Math.max(x.t, x.end || 0)))) + PPQ * 4;
    const first = track([[0, ...meta(3, plainMarks(cut(title, 60)))], [0, 0xff, 0x51, 3, (us >>> 16) & 255, (us >>> 8) & 255, us & 255], [0, 0xff, 0x58, 4, 4, 2, 24, 8], ...notes.map((x, i) => [tick(x.t), ...meta(6, lines[i])])], last);
    const second = track([[0, ...meta(3, 'Review notes')], [0, 0xe0, 0, 64], [last, 0xe0, 0, 64]], last);
    if (/[^\x00-\x7e]/.test(lines.join(''))) say.push('Some notes have accents, emoji or another script. MIDI files don\'t say how text is written, so an older program may show those letters wrong.');
    return { bytes: new Uint8Array([0x4d, 0x54, 0x68, 0x64, 0, 0, 0, 6, 0, 1, 0, 2, PPQ >> 8, PPQ & 255, ...first, ...second]), say };
  },
};
