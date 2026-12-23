import { frameRate, xmlText } from '../notes.mjs';
import { onFrames, markerLine, markerNote } from '../timeline.mjs';

// FCPXML 1.10, the version of Final Cut Pro 10.6, which later ones read too. Its DTD:
// https://developer.apple.com/documentation/professional-video-applications/document-type-definition
// Times are fractions of a second on the project's own frames, written over the numbers Final Cut itself uses.
const RATES = { 23.976: '2398', 24: '24', 25: '25', 29.97: '2997', 30: '30', 50: '50', 59.94: '5994', 60: '60' };

export default {
  id: 'finalcut', guide: 'final-cut', name: 'Final Cut Pro', group: 'Video', ext: 'fcpxml', takes: 'timed',
  what: 'Notes as markers in a new project: a to-do for each that asks for something, a plain marker for each like.',
  how: [
    'File > Import > XML, and pick the file. It adds an event with a project that holds only your notes.',
    'Open the project. Index > Tags lists the notes, and lets you tick each to-do off.',
    'To see them under your own cut: in your project press Command-A and Command-C, then in the notes project go to the start and choose Edit > Paste as Connected Clip.',
  ],
  options: { fps: { label: 'Frame rate', value: 30, help: "your project's own", choices: Object.keys(RATES).sort((a, b) => a - b).map(Number) } },
  write({ notes, title, options }) {
    const r = frameRate(options.fps), name = RATES[r.ntsc ? r.fps.toFixed(3).replace(/0$/, '') : r.base];
    if (!name) throw new Error(`frame rate ${options.fps}: Final Cut Pro projects run at ${Object.keys(RATES).sort((a, b) => a - b).join(', ')}`);
    const [num, den] = r.ntsc ? [1001, r.base * 1000] : [100, r.base * 100], time = (f) => (f ? `${f * num}/${den}s` : '0s');
    const at = onFrames(notes, r.fps), long = time(Math.max(...at.map((m) => m.frame + Math.max(1, m.length))) + r.base), t = xmlText(`${title} notes`);
    // A line break inside an attribute reads as a space unless it is written as a character number
    const attr = (s) => xmlText(s).replace(/\r?\n/g, '&#10;').replace(/\t/g, ' ');
    return { text: `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE fcpxml>
<fcpxml version="1.10">
<resources>
<format id="r1" name="FFVideoFormat1080p${name}" frameDuration="${num}/${den}s" width="1920" height="1080" colorSpace="1-1-1 (Rec. 709)"/>
</resources>
<library>
<event name="Review notes">
<project name="${t}">
<sequence format="r1" duration="${long}" tcStart="0s" tcFormat="NDF" audioLayout="stereo" audioRate="48k">
<spine>
<gap name="Gap" offset="0s" start="0s" duration="${long}">
${at.map(({ x, frame, length }) => `<marker start="${time(frame)}" duration="${time(Math.max(1, length))}" value="${attr(markerLine(x, 200))}"${x.meaning === 'like' ? '' : ' completed="0"'} note="${attr(markerNote(x))}"/>`).join('\n')}
</gap>
</spine>
</sequence>
</project>
</event>
</library>
</fcpxml>
` };
  },
};
