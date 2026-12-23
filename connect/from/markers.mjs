import { frameRate, codeFrames } from '../notes.mjs';
import { cut } from '../timeline.mjs';

// Marker lists as editors and sound software write them, told apart by what is in them:
//   Premiere's Export Markers (a table with In and Out; UTF-16), Audition's and Reaper's lists (a table with Start), Resolve's marker
//   EDL, Audacity's labels (two numbers, then the words) and Avid's marker text (user, timecode, track, color, comment).
function readText({ bytes, text }) {
  const wide = bytes?.[0] === 0xff && bytes[1] === 0xfe ? 'utf-16le' : bytes?.[0] === 0xfe && bytes[1] === 0xff ? 'utf-16be' : '';
  return (wide ? new TextDecoder(wide).decode(bytes) : text).replace(/^\ufeff/, '');
}
function table(text, sep) { // cells, with quotes where a cell needs them
  const rows = [[]];
  let cell = '', quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) { if (c !== '"') cell += c; else if (text[i + 1] === '"') { cell += '"'; i++; } else quoted = false; }
    else if (c === '"' && !cell) quoted = true;
    else if (c === sep) { rows.at(-1).push(cell); cell = ''; }
    else if (c === '\n') { rows.at(-1).push(cell.replace(/\r$/, '')); cell = ''; rows.push([]); }
    else cell += c;
  }
  rows.at(-1).push(cell.replace(/\r$/, ''));
  return rows.filter((r) => r.some((c) => c.trim()));
}
/** The app a list is from and its markers as { at, label }, `at` still in the app's own words; or null. */
function markersIn(text) {
  if (/\|M:/.test(text) && /^\s*\d+\s+\S+\s+V/m.test(text)) {
    const list = [];
    let at = '';
    for (const line of text.split(/\r?\n/)) {
      const e = /^\s*\d+\s+\S+\s+V\s+C\s+(\S+)\s+(\S+)\s+(\S+)/.exec(line), m = /\|M:(.*?)\s*(\|D:\d+\s*)?$/.exec(line);
      if (e) at = e[3]; else if (m && at) list.push({ at, label: m[1] });
    }
    return { app: 'DaVinci Resolve', list };
  }
  for (const sep of ['\t', ',']) {
    const rows = table(text, sep), head = rows[0]?.map((c) => c.trim().toLowerCase()) || [], col = (...n) => n.map((k) => head.indexOf(k)).find((i) => i >= 0) ?? -1;
    const name = col('marker name', 'name'), start = col('in', 'start');
    if (name < 0 || start < 0) continue;
    const more = col('description', 'comment');
    return { app: head[0] === '#' ? 'Reaper' : head.includes('in') ? 'Premiere Pro' : 'Adobe Audition', list: rows.slice(1).map((r) => ({ at: r[start] || '', label: r[name]?.trim() || r[more] || '' })) };
  }
  const rows = table(text.replace(/"/g, '\u0001'), '\t').map((r) => r.map((c) => c.replace(/\u0001/g, '"'))), num = /^\d+([.,]\d+)?$/;
  if (rows.length && rows.every((r) => r[0] === '\\' || (num.test(r[0]) && num.test(r[1])))) return { app: 'Audacity', list: rows.filter((r) => r[0] !== '\\').map((r) => ({ at: r[0].replace(',', '.'), label: r[2] || '' })) };
  if (rows.length && rows.every((r) => /^\d\d:\d\d:\d\d[:;]\d\d$/.test(r[1]) && r.length > 4)) return { app: 'Avid Media Composer', list: rows.map((r) => ({ at: r[1], label: r[4] })) };
  return null;
}
export default {
  id: 'markers', name: 'Markers from an editor', group: 'Video', accept: ['.csv', '.txt', '.edl'],
  what: "The markers on your timeline as the review page's key moments: names on its play bar, and in every note's time.",
  how: [
    'This one needs review.json, the file the page is built from. Does somebody else, or an AI agent, make your pages? Send them the file you just saved: the next steps are theirs.',
    'Copy the "moments" list into review.json: beside "title" when every option has the same timing, or inside one option when only its cut has it.',
    'Build the page again.',
  ],
  options: {
    fps: { label: 'Frame rate', value: 30, help: "the timeline's own; only Premiere, Resolve and Avid lists need it" },
    start: { label: 'Timeline starts at', value: 'auto', help: 'its first timecode, or auto: the whole hour before the first marker' },
  },
  read({ files, options }) {
    const r = frameRate(options.fps), say = [];
    const out = files.map((file) => {
      const got = markersIn(readText(file));
      if (!got) throw new Error(`${file.name}: not a marker list this reads. It takes the ones Premiere, Resolve, Avid, Audition, Reaper and Audacity export`);
      if (!got.list.length) throw new Error(`${file.name}: a marker list from ${got.app} with no markers in it`);
      let coded = false;
      const list = got.list.map(({ at, label }, i) => {
        const s = at.trim(), c = /^(?:(\d+):)?(\d+):(\d\d(?:\.\d+)?)$/.exec(s), f = codeFrames(s, r.base);
        const t = /^\d+(\.\d+)?$/.test(s) ? +s : c ? (+c[1] || 0) * 3600 + +c[2] * 60 + +c[3] : f ? f.frame / r.fps : NaN;
        if (f && !c) coded = true;
        if (!Number.isFinite(t)) throw new Error(`${file.name}: "${s}" is not a time this reads${/^\d+:\d\d:\d\d[:;]\d+$/.test(s) ? ` at ${options.fps} frames a second. Check the frame rate` : got.app === 'Reaper' ? '. Right-click the ruler in Reaper, choose Seconds, and export again' : '. Show the timeline in timecode and export again'}`);
        return { t, s, label: cut(label.replace(/\s+/g, ' ').trim(), 40) || `Marker ${i + 1}` };
      }).sort((a, b) => a.t - b.t);
      let from = 0;
      if (coded) {
        const auto = !options.start || options.start === 'auto', start = auto ? list[0].s.replace(/^(\d+):.*([:;])\d+$/, (_, h, c) => `${h}:00:00${c}00`) : options.start, f = codeFrames(start, r.base);
        if (!f) throw new Error(`timecode ${start}: write the timeline's start as 01:00:00:00`);
        from = f.frame / r.fps;
        say.push(`${file.name}: timecodes counted at ${options.fps} frames a second${from ? `, from ${start}` : ''}.`);
      }
      const early = list.filter((m) => m.t - from < -1e-6).length;
      if (early) throw new Error(`${file.name}: ${early} marker${early > 1 ? 's are' : ' is'} before ${options.start}. Check where the timeline starts`);
      say.push(`${file.name}: ${list.length} marker${list.length > 1 ? 's' : ''} from ${got.app}.`);
      const rows = list.map((m) => `    { "t": ${Math.round((m.t - from) * 1000) / 1000}, "label": ${JSON.stringify(m.label)} }`);
      return { name: `${file.name.replace(/\.\w+$/, '')}.moments.json`, text: `{\n  "moments": [\n${rows.join(',\n')}\n  ]\n}\n` };
    });
    return { files: out, say };
  },
};
