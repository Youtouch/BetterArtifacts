import { cut, markerName, markerNote, plainMarks, clock } from '../timeline.mjs';

// The list the Markers panel exports and imports: tabs between columns in a .csv, UTF-8 with a byte order mark. Compared with an export
// in github.com/zombak/csvtocue (markers.csv).
const text = (s) => plainMarks(s).replace(/\s+/g, ' ').replace(/"/g, "'").trim();
export default {
  id: 'audition', guide: 'sound', name: 'Adobe Audition', group: 'Sound', ext: 'csv', takes: 'timed',
  what: 'Notes as cue markers; a stretch is a range.',
  how: ['Open the sound the notes are about.', 'Window > Markers.', 'In the Markers panel press Import Markers, and pick the file.'],
  write({ notes }) {
    const rows = notes.map((x) => [text(markerName(x, 80)), clock(x.t), clock(x.end > x.t ? x.end - x.t : 0), 'decimal', 'Cue', text(markerNote({ ...x, title: cut(x.title, 1000) }, ' | '))]);
    return { text: '\ufeff' + [['Name', 'Start', 'Duration', 'Time Format', 'Type', 'Description'], ...rows].map((r) => r.join('\t')).join('\n') + '\n' };
  },
};
