// The notes in a feedback document, as a plain list that every connection writes out in its own app's format.
// Nothing here (or anywhere in connect/) reads a file or needs Node, so the same code runs on the command line and in
// the one-file page that tools/connect.mjs builds.
import { onModel, editWords, retimeWords, measureWords, mergeFeedback, tokenParts, expandSweep, retimesOf, picturesSaid, withTeam, oneLine, cutAt, wordsWhat, elementWhat } from '../tools/rounds.mjs';
const SPOKEN = 'Spoken note: listen to it on the review page';
/* Issues for a tracker, from a feedback file or a merged one: one per mark that asks for something (dislike,
 * change, idea; likes only with all), one per option note line, one per last-round note marked "not yet".
 * The page never talks to a tracker: the agent turns these into issues with its own tools, after the developer
 * says yes. Each keeps its reference (b#2), the one the reply file uses, so the agent can close the loop. */
export function feedbackIssues(doc, { all = false } = {}) {
  if (!doc?.options || typeof doc.options !== 'object') throw new Error('not a feedback file: no "options"');
  [doc] = withTeam([doc]); // what they settled, assigned or answered on their own notes
  const one = (s, n = 80) => { s = String(s).replace(/[\s\x00-\x1f\x7f-\x9f]+/g, ' ').trim(); return s.length > n ? cutAt(s, n - 1).trimEnd() + '…' : s; };
  const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
  // what was done on the picture, as someone reading the issue would say it: "Problem: crossed out phase", "Change on score"
  const means = { dislike: 'Problem', like: 'Keep', change: 'Change', idea: 'Idea' }, did = { pen: 'drawn on', loop: 'circled', circle: 'circled', cross: 'crossed out', arrow: 'arrow on', span: 'over', box: 'box around', text: 'text written on', measure: 'measured', words: 'words in' };
  const deed = (m, on) => `${means[m.meaning] || 'Note'}${m.kind === 'pin' || !did[m.kind] ? ` on ${on}` : `: ${m.kind === 'arrow' && m.to ? `arrow from ${on} to ${m.to.part || m.to.region}` : `${did[m.kind]} ${on}`}`}`;
  const pct = (v) => `${Math.round(v * 100)}%`, files = new Map((doc.set?.items || []).map((x) => [x.id, x.file || x.id]));
  const from = `From the review "${doc.title || doc.review}" (${doc.review}, round ${doc.round})`;
  const out = [];
  for (const [id, f] of Object.entries(doc.options)) {
    const where = f.where || {}, opt = id === 'set' && doc.set ? 'the pictures' : `option ${id} "${f.label || id}"`;
    for (const m of f.marks || []) {
      if (m.meaning === 'like' && !all) continue;
      if (m.resolved && !all) continue; // someone on the team settled it
      const pic = files.get(m.screen), also = [m.also?.options?.length ? `also on option ${m.also.options.map((o) => (doc.options[o]?.label ? `${o} "${doc.options[o].label}"` : o)).join(', ')}` : '', m.also?.times?.length ? `also at ${m.also.times.map((t) => `${t} s`).join(', ')}` : ''].filter(Boolean).join('; ');
      if (m.passage) { // a text: the words, where they are in the file, and what they should say
        const p = m.passage, by = m.by || doc.reviewer || '', q = (s, k = 60) => `“${one(s, k)}”`, line = `line${p.line?.[1] > p.line?.[0] ? `s ${p.line[0]} to ${p.line[1]}` : ` ${p.line?.[0] ?? 1}`}`;
        const say = m.kind === 'strike' ? `Take out ${q(p.quote)}` : m.kind === 'replace' ? `Say ${q(p.to)} instead of ${q(p.quote)}` : m.kind === 'insert' ? `Add ${q(p.to)} after ${q(p.quote)}` : m.label ? cap(m.label) : `${means[m.meaning] || 'Note'} on ${q(p.quote)}`;
        const block = (s) => String(s).trim().split('\n').map((l) => `> ${l}`).join('\n');
        out.push({ ref: `${id}#${m.n}`, title: one(`${say} (${p.file.split('/').pop()}, ${line})`, 100), body: [`${from}, ${p.file}, ${line}.`, `The text there:\n${block(p.quote)}`, m.kind === 'strike' ? 'Take it out.' : m.kind === 'replace' ? `It should say:\n${block(p.to)}` : m.kind === 'insert' ? `Add after it:\n${block(p.to)}` : '', m.label ? `"${m.label}"${by ? ` (${by})` : ''}` : by ? `From ${by}.` : '',
          m.voice ? `With a spoken note of ${Math.round(m.voice.seconds) || 1} s: listen to it on the review page.` : '', m.thread?.length ? `Replies: ${m.thread.map((x) => `${x.by}: "${x.text}"`).join(' / ')}` : '', m.assigned?.to ? `For ${m.assigned.to}.` : '', `Reference: ${id}#${m.n} (answer it as ${id}#${m.n} in the reply file).`].filter(Boolean).join('\n'),
          assignee: m.assigned?.to || '', labels: ['review', m.kind === 'comment' ? m.meaning || 'note' : 'edit', ...(m.resolved ? ['resolved'] : []), ...(m.pinned ? ['pinned'] : []), ...(Array.isArray(m.tags) ? m.tags.map((t) => String(t).trim().toLowerCase().replace(/\s+/g, '-')).filter(Boolean) : []), ...(['high', 'medium', 'low'].includes(m.priority) ? [`priority-${m.priority}`] : [])],
          option: id, part: `${p.file}, ${line}`, where: '', by, meaning: m.meaning || 'note', said: [m.kind === 'comment' ? '' : say, m.label].filter(Boolean).join(': '), priority: m.priority || '', ...(typeof m.id === 'string' ? { mark: m.id } : {}) });
        continue;
      }
      const on = m.kind === 'span' ? 'a stretch of the timeline' : m.model ? onModel(m.model) : m.on?.length ? m.on.join(', ') : pic || m.region || 'the picture';
      const place = (m.on || []).map((p) => where[p]).find(Boolean) || '';
      const what = m.words ? (m.words.to ? `Say “${m.words.to}” instead of “${m.words.from}”` : `Take out “${m.words.from}”`) : m.label ? cap(m.label) : m.voice ? SPOKEN : deed(m, on);
      const by = m.by || doc.reviewer || '';
      const body = [
        `${from}, ${opt}.`,
        `${deed(m, on)}${m.px ? `, at ${m.px.join(', ')} px` : m.at ? `, ${pct(m.at[0])} across and ${pct(m.at[1])} down the picture` : ''}.`,
        m.words ? `Change the words: ${wordsWhat(m.words)}` : '',
        m.label ? `"${m.label}"${by ? ` (${by})` : ''}` : by ? `From ${by}.` : '',
        Array.isArray(m.print?.at) ? `On paper: ${m.print.at.map((v) => `${v} ${m.print.unit}`).join(', ')} from the top left corner of the cut page${m.print.size ? `, ${m.print.size.join(' × ')} ${m.print.unit}` : ''}.` : '',
        measureWords(m.measure) ? `${cap(measureWords(m.measure))}.` : '',
        m.voice ? `With a spoken note of ${Math.round(m.voice.seconds) || 1} s: listen to it on the review page.` : '', m.images?.length ? `With ${m.images.length === 1 ? 'a reference picture' : `${m.images.length} reference pictures`} (${m.images.map((x) => x.name || 'picture').join(', ')}): in the feedback file.` : '',
        place ? `In the game: ${place}` : '',
        also ? `The same note: ${also}.` : '',
        m.element ? `Element: \`${elementWhat(m.element).replace(/`/g, "'")}\`` : '',
        Array.isArray(m.span) ? `From ${m.span[0]} s to ${m.span[1]} s${m.moment ? ` (from ${m.moment})` : ''}: the whole stretch, not one moment.` : m.t != null ? `At ${m.t} s${m.moment ? ` (${m.moment})` : ''}.` : '',
        m.play?.presses?.length ? `Input before the mark (last ${m.play.seconds} s): ${m.play.presses.map((p) => `${p.key} at ${p.at} s for ${p.held} s`).join(', ')}.` : '',
        m.clip ? `Video of those seconds: ${m.clip} (sent beside the feedback).` : '',
        m.width ? `On the page laid out ${m.width} px wide${m.px ? `, ${m.px[1]} px down` : ''}.` : '',
        pic ? `On the picture ${pic}.` : m.screen ? `On the ${m.screen} screen.` : '', m.seenAs ? `Seen in the ${m.seenAs} check.` : '',
        m.thread?.length ? `Replies: ${m.thread.map((x) => `${x.by}: "${x.text}"`).join(' / ')}` : '',
        m.assigned?.to ? `For ${m.assigned.to}${m.assigned.by && m.assigned.by !== m.assigned.to ? ` (assigned by ${m.assigned.by})` : ''}.` : '',
        m.reactions?.['👍']?.length ? `Agreed by ${m.reactions['👍'].join(', ')}.` : '', m.reactions?.['👎']?.length ? `Disagreed: ${m.reactions['👎'].join(', ')}.` : '',
        `Reference: ${id}#${m.n} (answer it as ${id}#${m.n} in the reply file).`,
      ].filter(Boolean).join('\n');
      out.push({ ref: `${id}#${m.n}`, title: one(`${what} (${pic ? pic : m.label || m.voice || m.words ? `${f.label || id}, ${on}` : f.label || id})`), body, assignee: m.assigned?.to || '', labels: ['review', m.meaning || 'note', ...(m.resolved ? ['resolved'] : []), ...(m.pinned ? ['pinned'] : []), ...(Array.isArray(m.tags) ? m.tags.map((t) => String(t).trim().toLowerCase().replace(/\s+/g, '-')).filter(Boolean) : []), ...(['high', 'medium', 'low'].includes(m.priority) ? [`priority-${m.priority}`] : [])], option: id, part: on, where: place, by, ...(Array.isArray(m.span) ? { t: m.span[0], end: m.span[1] } : Number.isFinite(m.t) ? { t: m.t } : {}), meaning: m.meaning || 'note', said: [wordsWhat(m.words), m.label].filter(Boolean).join(': '), priority: m.priority || '', ...(typeof m.id === 'string' ? { mark: m.id } : {}) });
    }
    for (const x of retimesOf(f).map((r) => ({ by: doc.reviewer || '', ...r }))) out.push({ ref: `${id}#timing`, title: one(`Timing: ${x.edits.map(editWords).join('; ')} (${f.label || id})`), body: `${from}, the timing ${x.by || 'they'} tried on ${opt} and want${x.by ? 's' : ''}:\n${retimeWords(x)}`, labels: ['review', 'change', 'timing'], option: id, part: '', where: '', by: x.by, said: x.edits.map(editWords).join('; ') });
    let last = doc.reviewer || ''; // merged notes say who once, on the first line of each person's note
    if (f.note) String(f.note).split('\n').filter((s) => s.trim()).forEach((line, i) => {
      const name = (doc.reviewers || []).find((r) => line.startsWith(`${r}: `)), by = (last = name || last), text = name ? line.slice(name.length + 2) : line;
      out.push({ ref: `${id}:note${i ? i + 1 : ''}`, title: one(`${cap(text)} (${f.label || id})`), body: `${from}, note on ${opt}${by ? ` from ${by}` : ''}:\n"${text}"`, labels: ['review', 'note'], option: id, part: '', where: '', by, said: text });
    });
  }
  for (const x of doc.checklist?.items || []) if (x?.verdict === 'fail') {
    const by = x.by?.fail?.join(', ') || doc.reviewer || '';
    out.push({ ref: `check#${x.id}`, title: one(`Check failed: ${x.text || x.id}`), body: [`${from}, checklist${x.group ? `, ${x.group}` : ''}${x.required ? ' (required)' : ''}.`, `"${x.text || x.id}": no${by ? ` (${by})` : ''}.`, x.note ? `"${x.note}"` : '', x.by?.pass ? `Passed for ${x.by.pass.join(', ')}.` : '', `Reference: check#${x.id} (answer it as check#${x.id} in the reply file).`].filter(Boolean).join('\n'), labels: ['review', 'change', 'checklist'], option: '', part: '', where: '', by, meaning: 'change', said: x.note || x.text || '', priority: '' });
  }
  for (const x of picturesSaid(doc)) {
    if (x.settled && !all) continue; // their words on a change they took, or on a picture that is out
    const who = x.by.reject?.join(', ') || doc.reviewer || '', said = String(x.note).split('\n').map(oneLine).filter(Boolean).join(doc.reviewers ? ' / ' : ' ');
    out.push({ ref: x.ref, title: one(`${x.rejected ? 'Rejected' : ''}${said ? `${x.rejected ? ': ' : ''}${x.rejected ? said : cap(said)}` : ' change'} (${x.file})`), body: [`${from}, the pictures.`, said ? `"${said}"${doc.reviewer ? ` (${doc.reviewer})` : ''}` : '', `On the picture ${x.file}${x.rejected ? `: the change is rejected${who ? ` by ${who}` : ''}` : ''}.`].filter(Boolean).join('\n'), labels: ['review', x.rejected ? 'rejected' : 'note'], option: '', part: x.file, where: '', by: doc.reviewer || '', said });
  }
  for (const [k, x] of Object.entries(doc.lastRound || {})) if (x?.ok === false) {
    const v = { ...Object.values(x.by || {}).find((o) => o?.said), ...x }, by = doc.reviewer || Object.entries(x.by || {}).filter(([, o]) => o?.ok === false).map(([n]) => n).join(', '), about = v.said ? oneLine(v.said) : ''; // `said` and `answer`: put in by tools/last-round.mjs
    out.push({ ref: k, title: one(`Not settled yet: ${v.text || about || k}`), body: [`${from}: ${by || 'the reviewer'} says the answer to last round's note ${k} didn't settle it${v.text ? `:\n"${v.text}"` : '.'}`, about ? `The note: "${about}"` : '', v.answer ? `The answer was: ${oneLine(v.answer)}` : '', v.where ? `In the game: ${v.where}` : ''].filter(Boolean).join('\n'), labels: ['review', 'reopened'], option: k.split('#')[0], part: '', where: v.where || '', by, said: v.text || about });
  }
  const overall = doc.overall || (doc.voice ? SPOKEN : '');
  if (all && overall) out.push({ ref: 'overall', title: one(`Overall: ${overall}`), body: `${from}, overall:\n${overall}`, labels: ['review', 'note'], option: '', part: '', where: '', by: doc.reviewer || '', said: overall });
  return out;
}
/** A frame number as timecode at a whole frame rate: 01:00:01:12. With drop, the numbering 29.97 and 59.94 timelines can use
 * (01:00:01;12): it skips the first two (or four) numbers of every minute but each tenth, so it keeps up with the clock. */
export function frameCode(frame, base, drop = false) {
  let f = Math.max(0, Math.round(frame));
  if (drop) {
    const d = base / 15, ten = base * 600 - d * 9, rest = f % ten;
    f += d * 9 * Math.floor(f / ten) + d * Math.max(0, Math.floor((rest - d) / (base * 60 - d)));
  }
  const p = (n) => String(n).padStart(2, '0');
  return `${[Math.floor(f / base / 3600), Math.floor(f / base / 60) % 60, Math.floor(f / base) % 60].map(p).join(':')}${drop ? ';' : ':'}${p(f % base)}`;
}
export const timecode = (s, fps) => frameCode(s * fps, fps);
/** Timecode as a frame number, and whether it counts drop-frame (a semicolon before the frames). */
export function codeFrames(code, base) {
  const m = /^(\d+):(\d\d?):(\d\d?)([:;.])(\d+)$/.exec(String(code).trim());
  if (!m || +m[2] > 59 || +m[3] > 59 || +m[5] >= base) return null;
  const drop = m[4] !== ':' && (base === 30 || base === 60), min = +m[1] * 60 + +m[2], d = drop ? base / 15 : 0;
  return { frame: (min * 60 + +m[3]) * base + +m[5] - d * (min - Math.floor(min / 10)), drop };
}
/** The notes with a time as a marker EDL, the file DaVinci Resolve reads with Timelines > Import > Timeline Markers from EDL.
 * One option at a time, since each option is its own cut; `start` is where the timeline begins (Resolve: 01:00:00:00), with a
 * semicolon before the frames when the timeline counts drop-frame. */
export function markersEdl(list, { fps = 30, rate = fps, start = '01:00:00:00', title = 'Review notes' } = {}) {
  if (!Number.isInteger(+fps) || fps < 1 || fps > 240) throw new Error(`frame rate ${fps}: a whole number of frames a second`);
  fps = +fps;
  const from = codeFrames(start, fps), COLOR = { dislike: 'Red', change: 'Yellow', like: 'Green', idea: 'Blue' };
  if (!from) throw new Error(`timeline start ${start}: write it as 01:00:00:00`);
  if (from.drop && rate === fps) throw new Error(`timeline start ${start}: only 29.97 and 59.94 count drop-frame. Set the frame rate to the timeline's own, or write the start as 01:00:00:00`);
  // Emoji come out garbled in Resolve's reader (checked by hand in 20.3 by github.com/yusufipk/OpenFrame), so they stay out
  const text = (s) => String(s).replace(/[\u{10000}-\u{10ffff}][\u200d\ufe0f]*/gu, '').replace(/[|\r\n]+/g, ' ').replace(/\s+/g, ' ').trim();
  const at = list.filter((x) => Number.isFinite(x.t)).sort((a, b) => a.t - b.t), used = new Set(), code = (f) => frameCode(from.frame + f, fps, from.drop);
  const L = [`TITLE: ${text(title)}`, `FCM: ${from.drop ? '' : 'NON-'}DROP FRAME`, ''];
  at.forEach((x, i) => {
    let f = Math.round(x.t * rate);
    while (used.has(f)) f++; // one marker to a frame
    used.add(f);
    const a = code(f), b = code(f + 1), len = x.end > x.t ? Math.max(1, Math.round(x.end * rate) - f) : 1, n = String(i + 1).padStart(3, '0');
    L.push(`${n}  001      V     C        ${a} ${b} ${a} ${b}  `, ` |C:ResolveColor${COLOR[x.meaning] || 'Blue'} |M:${text(`${x.by ? `${x.by}: ` : ''}${x.said || x.meaning} (${x.ref})`)} |D:${len}`, '');
  });
  return { text: L.join('\r\n') + '\r\n', markers: at.length, timeless: list.length - at.length };
}
/** Jira's own CSV import: Summary is the one field it needs, each label sits in a Labels column of its own, and an Assignee
 * is an e-mail address or an account id (`account`), so a bare name goes in the description instead.
 * https://support.atlassian.com/jira-software-cloud/docs/create-issues-using-the-csv-importer/ */
export function jiraCsv(list) {
  const n = Math.max(1, ...list.map((x) => x.labels.length)), who = list.some((x) => x.account), PRI = { high: 'High', medium: 'Medium', low: 'Low' };
  const head = ['Summary', 'Issue Type', 'Priority', 'Description', ...(who ? ['Assignee'] : []), ...Array(n).fill('Labels')];
  const q = (s) => csvCell(s, /^[=@\t\r]|^[+-][^]*(\w\(|\|)/); // Jira takes a "-5 px" as it is
  return [head.join(','), ...list.map((x) => [x.title, x.labels.includes('bug') ? 'Bug' : 'Task', PRI[x.priority] || 'Medium',
    x.assignee && !x.account ? `${x.body}\nAssign to: ${x.assignee}` : x.body, ...(who ? [x.account] : []), ...Array.from({ length: n }, (_, i) => (x.labels[i] || '').replace(/\s+/g, '-'))].map(q).join(','))].join('\r\n') + '\r\n';
}
// A spreadsheet runs a cell that starts with = + - or @ as a formula; with a ' in front it is a text
const csvCell = (s, risky = /^[=+\-@\t\r]/) => { s = String(s ?? ''); return `"${(risky.test(s) ? "'" + s : s).replace(/"/g, '""')}"`; };
export function issuesText(list, format = 'md', doc = {}) {
  if (format === 'jira') return jiraCsv(list);
  if (format === 'json' || format === 'github') return JSON.stringify(list.map(({ title, body, labels }) => ({ title, body, labels })), null, 1) + '\n';
  if (format === 'csv') {
    const q = (s) => csvCell(s);
    return ['Title,Description,Labels,Reference,Option,Part,Where,Reviewer,Assignee', ...list.map((x) => [x.title, x.body, x.labels.join(' '), x.ref, x.option, x.part, x.where, x.by, x.assignee || ''].map(q).join(','))].join('\r\n') + '\r\n';
  }
  const L = [`# Issues from ${doc.title || doc.review || 'the review'}${doc.round ? `, round ${doc.round}` : ''}`, ''];
  for (const x of list) L.push(`- [ ] **${x.title}** \`${x.ref}\` ${x.labels.filter((l) => l !== 'review').map((l) => `#${l}`).join(' ')}${x.assignee ? ` → ${x.assignee}` : ''}`, ...x.body.split('\n').map((s) => `  ${s}`), '');
  if (!list.length) L.push('Nothing to file: no notes or marks that ask for a change.');
  return L.join('\n');
}


/** Frame rates as editors name them: 23.976, 29.97 and 59.94 are 24, 30 and 60 frames counted at 1000/1001 speed. */
export function frameRate(fps) {
  const v = +String(fps).trim().replace(',', '.'); // 23,976 is how much of the world writes it
  if (!Number.isFinite(v) || v < 1 || v > 240) throw new Error(`frame rate ${fps}: a number of frames a second, like 24, 29.97 or 60`);
  const base = Math.round(v), ntsc = Math.abs(v - (base * 1000) / 1001) < 0.02 && Math.abs(v - base) > 0.001;
  if (!ntsc && Math.abs(v - base) > 0.001) throw new Error(`frame rate ${fps}: use a whole number, or 23.976, 29.97, 47.952, 59.94`);
  return { fps: ntsc ? (base * 1000) / 1001 : base, base, ntsc };
}
/** Whether something is a feedback document this code can walk through: options by name, each with a list of marks or none. */
export const isFeedback = (d) => !!d?.options && ['string', 'number'].includes(typeof d.review) && !!String(d.review) && typeof d.options === 'object' && !Array.isArray(d.options)
  && Object.values(d.options).every((o) => o && typeof o === 'object' && (o.marks == null || (Array.isArray(o.marks) && o.marks.every((m) => m && typeof m === 'object'))));
/** A feedback document, also from inside a database wrapper ({ data: {…} }), or an error in words. */
export function feedbackOf(d) {
  if (d && !d.options && d.data?.options) d = d.data;
  if (d?.pages && !d.options) throw new Error('this is a whole session: split it first (betterartifacts split), or save each page\'s feedback');
  if (!isFeedback(d)) throw new Error('not a feedback file from a review page');
  return d;
}
const lineOf = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();
export const MEANING_RGB = { dislike: [229, 72, 77], change: [245, 166, 35], like: [48, 164, 108], idea: [62, 99, 221] };
/** The merged file among several of one round, or null; an error when it can't stand for the others. */
export function mergedOf(docs) {
  const merged = docs.filter((d) => d.status === 'merged'), about = `${docs[0].review} round ${docs[0].round}`;
  if (merged.length > 1) throw new Error(`${about}: two merged files. Give only the newest one`);
  if (!merged.length) return null;
  const has = (merged[0].reviewers || []).map((n) => n.toLowerCase()), left = docs.find((d) => d.status !== 'merged' && !has.includes(oneLine(d.reviewer).toLowerCase()));
  if (left) throw new Error(`${about}: the merged file doesn't have ${left.reviewer || 'everyone'}'s notes. Give everyone's own files and leave the merged one out`);
  return merged[0];
}
/** The files of one round as they count: a merged one stands for everyone in it, someone's newest file for their older ones,
 * and what the team said on a note (settled, replies) is on the note. */
export function roundOf(docs) {
  if (docs.length > 1) {
    const [a] = docs, b = docs.find((d) => String(d.review) !== String(a.review)) || docs.find((d) => +d.round !== +a.round);
    if (b) throw new Error(String(b.review) !== String(a.review) ? `these files are from different reviews ("${a.title || a.review}" and "${b.title || b.review}"): give one review's files at a time` : `these files are from rounds ${a.round} and ${b.round}: take one of them off`);
    const merged = mergedOf(docs), when = (d) => String(d.sentAt || d.updatedAt || ''), who = (d) => oneLine(d.reviewer).toLowerCase();
    docs = merged ? [merged] : docs.filter((d, i) => !who(d) || !docs.some((x, j) => i !== j && who(x) === who(d) && (when(x) > when(d) || (when(x) === when(d) && j > i))));
  }
  return withTeam(docs);
}
/** Several people's files as one list: with more than one, a reference says whose it is ("Sam:b#1"), as on the page. */
export function allNotes(docs, { all = true } = {}) {
  return withTeam(docs).flatMap((d) => feedbackIssues(d, { all }).map((x) => ({ ...x, doc: d, ref: docs.length > 1 && d.reviewer ? `${d.reviewer}:${x.ref}` : x.ref })));
}
/**
 * The notes with a time, oldest first, for one option (each option is its own cut): { t, end?, by, ref, meaning, said, title,
 * labels }. A note also placed at other moments or on other options is there once for each, and a timing someone tried is a marker on
 * each stretch they changed. Notes the team settled are left out.
 */
export function timedNotes(docs, option) {
  const many = (docs = roundOf(docs)).length > 1, out = [], want = (id) => option == null || id === option;
  for (const d of docs) for (const [id, f] of Object.entries(d.options || {})) {
    const ref = (r) => (many && d.reviewer ? `${d.reviewer}:` : '') + `${id}#${r}`;
    for (const m of f.marks || []) {
      const span = Array.isArray(m.span) ? m.span : null, t = span ? +span[0] : m.t;
      if (m.resolved) continue;
      const x = { option: id, by: m.by || d.reviewer || '', ref: ref(m.n), meaning: m.meaning || 'note', said: lineOf(m.label) || (m.voice ? SPOKEN : ''), labels: Array.isArray(m.tags) ? m.tags.map(lineOf) : [], priority: m.priority || '', at: m.at || null, also: m.also?.options || [], ...(m.thread?.length ? { replies: m.thread.map((r) => ({ by: r.by || '', said: lineOf(r.text) })) } : {}) };
      x.title = x.said || `${x.meaning}${m.on?.length ? ` on ${m.on.join(', ')}` : ''}`;
      for (const o of option == null ? [id] : new Set([id, ...x.also])) if (want(o)) { // the same note on another option, at the same time in its loop
        if (Number.isFinite(t)) out.push({ ...x, option: o, t, ...(span && +span[1] > t ? { end: +span[1] } : {}) });
        for (const u of m.also?.times || []) if (Number.isFinite(+u)) out.push({ ...x, option: o, t: +u });
      }
    }
    if (want(id)) for (const r of retimesOf(f)) for (const e of r.edits) {
      const t = e.do === 'hold' ? +e.at : +e.from;
      if (Number.isFinite(t)) out.push({ option: id, by: r.by || d.reviewer || '', ref: ref('timing'), meaning: 'change', said: editWords(e), title: `Timing: ${editWords(e)}`, labels: ['timing'], priority: '', at: null, also: [], t, ...(+e.to > t ? { end: +e.to } : {}) });
    }
  }
  return out.sort((a, b) => a.t - b.t);
}
/** The option whose notes to write when nobody said: the only one with timed notes, or the pick. '' when it's a guess. */
export function timedOption(docs) {
  const all = timedNotes(docs), own = [...new Set(all.map((x) => x.option))], ids = [...new Set([...own, ...all.flatMap((x) => x.also)])], pick = docs.map((d) => d.pick).find((p) => ids.includes(p));
  return { ids, option: own.length === 1 ? own[0] : pick && docs.every((d) => !d.pick || d.pick === pick) ? pick : '' };
}
/** A review.json given along with the feedback: it knows each value's unit and what it was. { docs, review } */
export function apartReview(list) {
  const is = (d) => Array.isArray(d?.options) || !!(d?.review && d.set && !d.options); // a set of pictures needs no options
  return { docs: list.filter((d) => !is(d)), review: list.find(is) || null };
}
/**
 * The picked option's values that differ from Today, for connections that take 'values':
 * { option, label, values: [{ token, value, src, type, unit, was }] }. value is text. type and unit are only sure with the review.json.
 */
export function pickedValues(docs, review = null) {
  const d = docs.length > 1 ? mergeFeedback(docs) : docs[0], option = d.pick, label = d.options?.[option]?.label || review?.options?.find((o) => o.id === option)?.label || option;
  if (!option) throw new Error(docs.length > 1 ? 'these people picked different options: choose one person\'s file' : 'no option is picked in this feedback, so there are no values to write');
  if (review && review.review !== d.review) throw new Error(`the review.json is for "${review.review}", and the feedback for "${d.review}"`);
  const defs = review ? expandSweep(review).tokens || {} : {}, set = d.apply?.option === option ? d.apply.set || [] : [];
  const values = set.map(({ token, value, src = '' }) => {
    const t = defs[token], str = typeof t === 'string', words = str ? t.split(/\s[~?:]/)[0].split(/\s+/) : [], v = String(value);
    const unit = str ? words.find((w) => /^(px|ms|s|deg|%|hz)$/.test(w)) || (/ \?.*\bin (rem|em|ch|lh|v[wh]|vmin|vmax|fr|turn|rad)\b/i.exec(t) || [])[1]?.toLowerCase() || '' : t?.type === 'px' ? 'px' : t?.unit || '';
    const type = /^#([0-9a-f]{6}|[0-9a-f]{8})$/i.test(v) ? 'color' : v.trim() && Number.isFinite(+v) && !words.includes('text') ? 'number' : /^(true|false)$/.test(v) ? 'bool' : 'text';
    const def = str ? tokenParts(t).def : t?.default;
    return { token, value: v, src, type, unit, was: def === undefined ? '' : type === 'text' ? String(def).replace(/_/g, ' ') : String(def) };
  });
  if (!values.length) throw new Error(`the pick, "${label}", has the same values as today, so there is nothing to write (pictures and moved parts aren't values)`);
  return { option, label, values };
}
export const optionLabel = (docs, id) => docs.map((d) => d.options?.[id]?.label).find(Boolean) || id;
export const xmlText = (s) => String(s ?? '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
/** Rows of cells as CSV with every cell quoted, lines ending in CRLF (what Excel and every importer reads). */
export const csvText = (rows, sep = ',') => rows.map((r) => r.map((c) => `"${String(c ?? '').replace(/"/g, '""')}"`).join(sep)).join('\r\n') + '\r\n';
