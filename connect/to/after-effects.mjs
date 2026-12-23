import { markerLine } from '../timeline.mjs';

// A script instead of a file to import: After Effects reads no marker files. MarkerValue, its duration and label:
// https://ae-scripting.docsforadobe.dev/other/markervalue/ . The labels are After Effects' own first set: 1 red, 2 yellow, 8 blue, 9 green.
// ExtendScript is JavaScript from 1999 (ES3), and reads a file in the computer's own encoding, so the script is plain ASCII.
const LABEL = { dislike: 1, change: 2, like: 9, idea: 8 };
const ascii = (s) => JSON.stringify(s).replace(/[\u007f-\uffff]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`);

export default {
  id: 'after-effects', name: 'After Effects', group: 'Video', ext: 'jsx', takes: 'timed',
  what: 'A script that adds the notes to your composition as markers.',
  how: [
    'Open the composition the review was made from, and click in its timeline.',
    'File > Scripts > Run Script File, and pick the file.',
    'It says how many markers it added. Edit > Undo takes them all out again.',
  ],
  write({ notes, title }) {
    const list = notes.map((x) => `  [${+x.t.toFixed(4)}, ${x.end > x.t ? +(x.end - x.t).toFixed(4) : 0}, ${LABEL[x.meaning] || LABEL.idea}, ${ascii(markerLine(x, 2000))}]`);
    return { text: `// Review notes as composition markers: File > Scripts > Run Script File
(function () {
var title = ${ascii(title)};
// seconds from the start, length in seconds, label color, words
var notes = [
${list.join(',\n')}
];
var comp = app.project ? app.project.activeItem : null;
if (!comp || !(comp instanceof CompItem)) {
  alert("Open the composition these notes are about, click in its timeline, and run this script again.\\n\\n" + title);
  return;
}
var markers = comp.markerProperty, frame = comp.frameDuration, added = 0, there = 0, late = 0;
function taken(t) { // the marker on this frame, if there is one: writing over it would lose it
  if (!markers.numKeys) return 0;
  var i = markers.nearestKeyIndex(t);
  return Math.abs(markers.keyTime(i) - t) < frame / 2 ? i : 0;
}
app.beginUndoGroup("Add review notes");
try {
  for (var n = 0; n < notes.length; n++) {
    var t = Math.round(notes[n][0] / frame) * frame, same = false, k;
    while (k = taken(t)) {
      if (markers.keyValue(k).comment === notes[n][3]) { same = true; break; }
      t += frame;
    }
    if (same) { there++; continue; }
    if (t > comp.duration) late++;
    var m = new MarkerValue(notes[n][3]);
    m.duration = notes[n][1];
    try { m.label = notes[n][2]; } catch (e) {} // After Effects before 16.0 has no marker colors
    markers.setValueAtTime(t, m);
    added++;
  }
} finally {
  app.endUndoGroup();
}
alert(added + (added === 1 ? " note" : " notes") + " added as markers to " + comp.name + "."
  + (there ? "\\n" + there + " already there." : "")
  + (late ? "\\n" + late + " after the end of the composition: is this the right one?" : ""));
})();
` };
  },
};
