import { markersEdl, frameRate } from '../notes.mjs';
import { refOf } from '../timeline.mjs';

export default {
  id: 'resolve', name: 'DaVinci Resolve', group: 'Video', ext: 'edl', takes: 'timed',
  what: 'Notes as timeline markers, in the color of what they ask for.',
  how: ['In the Media Pool, right-click the timeline.', 'Timelines > Import > Timeline Markers from EDL, and pick the file.'],
  options: {
    fps: { label: 'Frame rate', value: 30, help: 'the timeline\'s own' },
    start: { label: 'Timeline starts at', value: '01:00:00:00', help: 'as Resolve shows it; 01:00:00;00 if it counts drop-frame' },
  },
  write({ notes, title, options }) {
    const r = frameRate(options.fps);
    return { text: markersEdl(notes.map((x) => ({ ...x, said: x.title, ref: refOf(x) })), { fps: r.base, rate: r.fps, start: options.start, title }).text };
  },
};
