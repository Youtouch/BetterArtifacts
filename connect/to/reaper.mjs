import { MEANING_RGB } from '../notes.mjs';
import { markerLine, plainMarks } from '../timeline.mjs';

// The list the Region/Marker Manager writes with its ruler in seconds: #,Name,Start,End,Length,Color, with M1 for a marker and R1 for
// a region. Compared with exports in github.com/mokabyls/reaper2gma3 (demo) and forum.mod.audio/t/12494. Reaper reads the times in
// whatever its ruler shows, hence the first step.
const hex = (c) => c.map((v) => v.toString(16).padStart(2, '0')).join('').toUpperCase();
export default {
  id: 'reaper', guide: 'sound', name: 'Reaper', group: 'Sound', ext: 'csv', takes: 'timed',
  what: 'Moments as markers and stretches as regions, in the color of what they ask for.',
  how: ['Right-click the ruler and choose Seconds.', 'View > Region/Marker Manager.', 'Right-click its list, choose Import regions/markers, and pick the file.'],
  write({ notes }) {
    let m = 0, r = 0;
    // No sample shows how Reaper quotes a name with a comma in it, so a name has none
    const name = (x) => plainMarks(markerLine(x, 200)).replace(/\s+/g, ' ').replace(/,/g, ';').replace(/"/g, "'");
    const rows = notes.map((x) => {
      const long = x.end > x.t, at = [x.t, ...(long ? [x.end, x.end - x.t] : [])].map((s) => s.toFixed(3));
      return [long ? `R${++r}` : `M${++m}`, name(x), at[0], at[1] || '', at[2] || '', hex(MEANING_RGB[x.meaning] || MEANING_RGB.idea)].join(',');
    });
    return { text: ['#,Name,Start,End,Length,Color', ...rows].join('\n') + '\n' };
  },
};
