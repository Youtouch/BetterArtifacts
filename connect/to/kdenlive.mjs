import { frameRate } from '../notes.mjs';
import { markerLine, onFrames } from '../timeline.mjs';

// Kdenlive's own guides file, as its Export button writes it: frames, words, and the number of a color category. The numbers are the
// categories a new project comes with. https://docs.kdenlive.org/en/cutting_and_assembling/guides.html
const TYPE = { dislike: 8, change: 4, like: 3, idea: 1 };
export default {
  id: 'kdenlive', name: 'Kdenlive', group: 'Video', ext: 'json', takes: 'timed',
  what: 'Notes as timeline guides, in the color of what they ask for.',
  how: ['View > Guides opens the list of guides.', 'Its menu button is at the bottom right: Import, and pick the file.'],
  options: { fps: { label: 'Frame rate', value: 25, help: 'your project\'s own, like 23.976, 25 or 29.97' } },
  write({ notes, options }) {
    return { text: JSON.stringify(onFrames(notes, frameRate(options.fps).fps).map(({ x, frame, length }) => ({ comment: markerLine(x, 300), duration: length, pos: frame, type: TYPE[x.meaning] ?? 0 })), null, 1) };
  },
};
