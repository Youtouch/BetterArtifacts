import { frameRate, frameCode, codeFrames } from '../notes.mjs';
import { onFrames, plainMarks, COLORS, cut, refOf } from '../timeline.mjs';

// The text file the Markers window exports and imports: user, timecode, track, color, comment, length in frames, an empty column and
// the color again, with tabs between. Compared with a file Media Composer wrote
// (github.com/snorkem/avid-media-composer-scripts, MediaSilo_to_Avid_Markers/Sample Files).
export default {
  id: 'avid', name: 'Avid Media Composer', group: 'Video', ext: 'txt', takes: 'timed',
  what: 'Notes as markers on V1, in the color of what they ask for.',
  how: ['Open your sequence, so it is in the Record monitor.', 'Tools > Markers.', 'Right-click in the Markers window, choose Import Markers, and pick the file.'],
  options: {
    fps: { label: 'Frame rate', value: 24, help: "your sequence's own, like 23.976 or 25" },
    start: { label: 'Sequence starts at', value: '01:00:00:00', help: 'its first timecode; 01:00:00;00 if it counts drop-frame' },
    track: { label: 'Track', value: 'V1', help: 'one your sequence has' },
  },
  write({ notes, options }) {
    const r = frameRate(options.fps), from = codeFrames(options.start, r.base), at = onFrames(notes, r.fps), say = [];
    if (!from) throw new Error(`timecode ${options.start}: write the sequence's start as 01:00:00:00`);
    if (from.drop && !r.ntsc) throw new Error(`timecode ${options.start}: only 29.97 and 59.94 count drop-frame. Set the frame rate to the sequence's own, or write the start as 01:00:00:00`);
    if (!/^(V|A|TC)\d*$/i.test(options.track)) throw new Error(`track ${options.track}: write it as Avid does, like V1, A2 or TC1`);
    const code = (f) => frameCode(from.frame + f, r.base, from.drop), text = (s) => plainMarks(s).replace(/\s+/g, ' ').trim();
    // Media Composer can refuse a file whose markers overlap, so a stretch that runs into the next note says its end in words instead
    const rows = at.map(({ x, frame, length }, i) => {
      const clash = length && i + 1 < at.length && frame + length > at[i + 1].frame, c = COLORS[x.meaning] || 'Blue';
      return [text(x.by) || 'Review', code(frame), options.track.toUpperCase(), c, text(`${cut(x.title, 1000)}${clash ? ` (until ${code(frame + length)})` : ''} (${refOf(x)})`), clash ? 1 : Math.max(1, length), '', c].join('\t');
    });
    if (/[^\x00-\x7e]/.test(rows.join(''))) say.push('Some notes have accents, emoji or another script. If they come in garbled, open the file in a text editor (Notepad, TextEdit), choose Save As with another encoding, and import that file.');
    return { text: rows.join('\n') + '\n', say };
  },
};
