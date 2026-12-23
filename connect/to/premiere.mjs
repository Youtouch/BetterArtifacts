import { frameRate, xmlText } from '../notes.mjs';
import { onFrames, markerName, markerNote } from '../timeline.mjs';

// Final Cut Pro 7 XML, laid out as Premiere's own File > Export > Final Cut Pro XML writes it (compared with the two real exports in
// github.com/OpenTimelineIO/otio-fcp-adapter). Premiere reads sequence markers from it, says Adobe staff:
// https://community.adobe.com/questions-729/import-markers-1392955
// pproColor is a marker's color as 0xAABBGGRR. The numbers are Premiere's marker colors as two other tools write them
// (github.com/yusufipk/OpenFrame, github.com/Zenvi-pro/zenvi-core), and each decodes to the color it is named for.
const COLOR = { dislike: 0xff362cd2, change: 0xff2ba1d0, like: 0xff378671, idea: 0xfffc8d42 };

export default {
  id: 'premiere', name: 'Premiere Pro', group: 'Video', ext: 'xml', takes: 'timed',
  what: 'Notes as sequence markers, in the color of what they ask for.',
  how: [
    'File > Import, and pick the file. It adds a sequence with your notes as markers, over one long clip.',
    'To move them to your own cut: in the Markers menu, turn on Copy Paste Includes Sequence Markers.',
    'In the new sequence, select the clip and copy it.',
    'In your own sequence, target an empty video track, put the playhead at the start, and paste. Then delete the pasted clip; the markers stay.',
  ],
  options: { fps: { label: 'Frame rate', value: 30, help: "your sequence's own, like 23.976, 25 or 29.97" } },
  write({ notes, title, options }) {
    const r = frameRate(options.fps), at = onFrames(notes, r.fps), rate = `<rate><timebase>${r.base}</timebase><ntsc>${r.ntsc ? 'TRUE' : 'FALSE'}</ntsc></rate>`;
    const long = Math.max(...at.map((m) => m.frame + Math.max(1, m.length))) + r.base; // a second more: a marker at the very end of the clip isn't copied with it
    return { text: `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE xmeml>
<xmeml version="4">
<sequence id="sequence-1">
<duration>${long}</duration>
${rate}
<name>${xmlText(title)} notes</name>
<media>
<video>
<format><samplecharacteristics>${rate}<width>1920</width><height>1080</height><anamorphic>FALSE</anamorphic><pixelaspectratio>square</pixelaspectratio><fielddominance>none</fielddominance><colordepth>24</colordepth></samplecharacteristics></format>
<track>
<generatoritem id="clipitem-1">
<name>Review notes</name><enabled>TRUE</enabled><duration>${long}</duration><start>0</start><end>${long}</end><in>0</in><out>${long}</out>
${rate}
<effect><name>Color</name><effectid>Color</effectid><effectcategory>Matte</effectcategory><effecttype>generator</effecttype><mediatype>video</mediatype><parameter authoringApp="PremierePro"><parameterid>fillcolor</parameterid><name>Color</name><value><alpha>0</alpha><red>0</red><green>0</green><blue>0</blue></value></parameter></effect>
</generatoritem>
<enabled>TRUE</enabled><locked>FALSE</locked>
</track>
</video>
</media>
<timecode>${rate}<string>00:00:00:00</string><frame>0</frame><displayformat>NDF</displayformat></timecode>
${at.map(({ x, frame, length }) => `<marker><comment>${xmlText(markerNote(x))}</comment><name>${xmlText(markerName(x))}</name><in>${frame}</in><out>${length ? frame + length : -1}</out><pproColor>${COLOR[x.meaning] || COLOR.idea}</pproColor></marker>`).join('\n')}
</sequence>
</xmeml>
` };
  },
};
