import { markerLine } from '../timeline.mjs';

// Audacity's label file: start, end and words, with tabs between, UTF-8. https://manual.audacityteam.org/man/importing_and_exporting_labels.html
export default {
  id: 'audacity', guide: 'sound', name: 'Audacity', group: 'Sound', ext: 'txt', takes: 'timed',
  what: 'Notes as a label track.',
  how: ['Open the sound the notes are about.', 'File > Import > Labels, and pick the file.'],
  write({ notes }) {
    return { text: notes.map((x) => [x.t.toFixed(6), (x.end > x.t ? x.end : x.t).toFixed(6), markerLine(x, 500).replace(/\s+/g, ' ')].join('\t')).join('\n') + '\n' };
  },
};
