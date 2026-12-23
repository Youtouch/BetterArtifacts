// What every issue tracker has in common: the notes as issues with a reference that survives the tracker, and the way back,
// from an export of those issues to the reply file for the next round (spec/reply.md). connect/to/ and connect/from/
// hold one small file per tracker; tools/issues-github.mjs files the same issues straight into a repository.
import { feedbackIssues, feedbackOf, mergedOf } from './notes.mjs';
import { mergeFeedback, oneLine } from '../tools/rounds.mjs';

export const PEOPLE = { label: 'Who is who', value: '', help: 'for assigned notes, their name there: Mia=mia@example.com, Ana=ana@example.com' };
/** "Mia=mia@example.com, Ana=ana" as a lookup; '' for someone it doesn't name. */
export function accounts(text) {
  const by = new Map(String(text || '').split(/[,;\n]/).map((s) => s.split('=').map((x) => x.trim())).filter(([a, b]) => a && b).map(([a, b]) => [a.toLowerCase(), b]));
  return (name) => by.get(oneLine(name).toLowerCase()) || '';
}
/** What "who is who" didn't do: it is about who a note is assigned to, not about who wrote it, and people expect the other. */
export function peopleSay(notes, text) {
  if (!String(text || '').trim()) return [];
  const at = accounts(text), to = [...new Set(notes.map((x) => oneLine(x.assignee)).filter(Boolean))], lost = to.filter((n) => !at(n));
  if (!to.length) return ['Nobody is assigned: "Who is who" (--people) is for the people a note was assigned to on the page (Assign, under a note), and no note here was. Who wrote each note is in its text.'];
  return lost.length ? [`No account given for ${lost.join(', ')}, who ${lost.length > 1 ? 'have' : 'has'} notes assigned.`] : [];
}
const slugName = (s) => oneLine(s).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-');
/* One document per review and round. Several people's files become one merged document, as `review.mjs merge` makes it:
 * replies sit under the note they answer, what the team settled is left out, and each note has one number. */
function reviewsOf(docs) {
  const groups = new Map();
  for (const d of docs.map(feedbackOf)) { const k = `${d.review}\n${d.round}`; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(d); }
  return [...groups.values()].map((g) => {
    if (g.length === 1) return g[0];
    const merged = mergedOf(g);
    if (merged) return merged;
    // in the order of their file names, so the numbers are the same however the files were given
    return mergeFeedback(g.map((d, i) => [slugName(d.reviewer) || '\uffff', i, d]).sort(([a, i], [b, j]) => (a < b ? -1 : a > b ? 1 : i - j)).map((x) => x[2]));
  });
}
/**
 * The notes as issues for a tracker: { review, round, ref, title, lines, labels, priority, assignee, by, option, label, part,
 * where, said, mark }. `ref` is the key the reply file uses (`b#2`, `b#note`); a second line of a note is `b#note2`, and a
 * note from the round before that still isn't settled is `again/b#2`.
 */
export function trackerNotes(docs, { all = false } = {}) {
  return reviewsOf(docs).flatMap((doc) => {
    const used = new Set();
    return feedbackIssues(doc, { all }).map((x) => {
      let ref = x.labels.includes('reopened') ? `again/${x.ref}` : x.ref.replace(/:note(\d*)$/, '#note$1'), n = 2;
      while (used.has(ref)) ref = `${ref.replace(/(timing)\d+$/, '$1')}${n++}`; // two people's timing on one option
      used.add(ref);
      const lines = x.body.replace(/\nReference: .*$/, '').split('\n').map((s) => s.trim()).filter(Boolean);
      return { ...x, ref, review: doc.review, round: doc.round, lines, label: x.option === 'set' && doc.set ? '' : doc.options?.[x.option]?.label || x.option };
    });
  });
}
export const mergedSay = (docs) => {
  const g = docs.map(feedbackOf), many = new Set(g.map((d) => `${d.review}\n${d.round}`)).size < g.length && g.every((d) => d.status !== 'merged');
  return many ? ['Several people\'s notes, as one list. Start the next round from the same list, so the answers find their notes: betterartifacts merge <folder>, then betterartifacts next with the file it writes.'] : [];
};

// ---------- the reference ----------
// Kept twice where the tracker allows it: a line people can read, and in Markdown also a comment nobody sees.
const enc = (s) => String(s).replace(/[^\p{L}\p{N}_.#/-]/gu, encodeURIComponent).replace(/--/g, '-%2D');
const dec = (s) => { try { return decodeURIComponent(s); } catch { return s; } };
export const shortRef = (x) => `${oneLine(x.review)} r${x.round} ${enc(x.ref)}`;
export const refLine = (x) => `Review reference: ${shortRef(x)}`;
export const marker = (x) => `<!-- betterartifacts:${enc(x.review)}:${x.round}:${enc(x.ref)}${x.by ? ` by:${enc(x.by)}` : ''}${x.mark ? ` id:${enc(x.mark)}` : ''} -->`;
const plainText = (s) => String(s ?? '').replace(/<br\s*\/?>|<\/(p|div|li)>/gi, '\n').replace(/<[^>\n]*>/g, '').replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#0?35;/g, '#').replace(/&amp;/g, '&').replace(/`/g, '').replace(/\\([^\w\s])/g, '$1');
/** The review, round and note an issue's text is about, or null: { review, round, ref, by, mark }. */
export function readRef(text) {
  text = String(text ?? '');
  let m = /<!--\s*betterartifacts:([^:\s]+):(\d+):(\S+?)(?:\s+by:(\S+))?(?:\s+id:(\S+))?\s*-->/.exec(text);
  if (m) return { review: dec(m[1]), round: +m[2], ref: dec(m[3]), by: dec(m[4] || ''), mark: dec(m[5] || '') };
  const t = plainText(text);
  m = /Review reference:\s*(\S.*?) r(\d+) (\S+)/.exec(t) || /\[([^[\]\n]+?) r(\d+) ([^\s[\]]+#[^\s[\]]+|overall)\]/.exec(t);
  if (m) return { review: m[1], round: +m[2], ref: dec(m[3]), by: '', mark: '' };
  // files made by `issues` before there was a reference line
  const r = /\(([^()\n]+), round (\d+)\)/.exec(t), k = /\bReference: (\S+#\d+)/.exec(t);
  return r && k ? { review: r[1], round: +r[2], ref: k[1], by: '', mark: '' } : null;
}
/** Is this the same note? A mark's own id holds when a merge numbers it again; the reference decides for the rest. */
export function sameNote(a, b) {
  if (a.review !== b.review || +a.round !== +b.round) return false;
  if (a.mark && b.mark && a.by && b.by && !/^again\//.test(a.ref + b.ref)) return a.mark === b.mark && a.by === b.by && (a.ref.split('#')[0] === b.ref.split('#')[0] || a.mark.length > 8);
  return a.ref === b.ref;
}

// ---------- the text of an issue ----------
export const textBody = (x, gap = '\n') => [...x.lines, refLine(x)].join(gap);
// In Markdown on GitHub and GitLab a reviewer's "@Mia" would notify a stranger, "#2" link an issue and "<b>" vanish.
const mdSafe = (s) => s.split(/(https?:\/\/[^\s"<>]+)/).map((p, i) => (i % 2 ? p : p.replace(/&(?=#?\w+;)/g, '&amp;').replace(/</g, '&lt;').replace(/#(?=\d)/g, '#&#8203;').replace(/@(?=[\w-])/g, '@&#8203;'))).join('');
/** The body as Markdown that only shows what the reviewer wrote: no mentions, links to issues, tags or commands. */
export function mdBody(x, { gap = '\n', labels = [] } = {}) {
  const at = 'In the game: ', lines = x.lines.map((l) => (l.startsWith(at) ? `${at}\`${l.slice(at.length).replace(/`/g, "'")}\`` : mdSafe(l).replace(/^\//, '\\/')));
  return [...lines, ...(gap === '\n' ? [''] : []), ...(labels.length ? [`Labels: ${labels.join(', ')}`] : []), `Review reference: \`${shortRef(x)}\``, marker(x)].join(gap);
}
export const htmlBody = (x) => [...x.lines, refLine(x)].map((l) => `<p>${l.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')}</p>`).join('');
/** All of a note in one line, for trackers where a card is only its title. */
export function oneLineNote(x) {
  if (x.labels.includes('timing')) x = { ...x, said: '' }; // its title says "Timing"
  const said = x.said ? `"${x.said}"` : '', rest = said ? x.lines.join('\n').replace(said.split('\n').map((s) => s.trim()).filter(Boolean).join('\n'), '') : x.lines.join('\n');
  const more = rest.split('\n').slice(1).map((s) => s.replace(/^\s*\([^()]*\)\s*$/, '').replace(/\.$/, '').trim()).filter((s) => s && !(x.by && s === `From ${x.by}`));
  const parts = [x.said ? x.said.charAt(0).toUpperCase() + x.said.slice(1) : x.title, x.label && x.option ? `option ${x.label}` : '', ...more, x.by ? `from ${x.by}` : '', x.priority ? `priority ${x.priority}` : '', ownLabels(x).length ? `labels: ${ownLabels(x).join(', ')}` : ''];
  return `${oneLine(parts.filter(Boolean).join(' · '))} [${shortRef(x)}]`;
}
/** Labels without the priority one, for trackers that have a priority of their own; no commas, since commas part them. */
export const ownLabels = (x) => [...new Set(x.labels.filter((l) => !/^priority-(high|medium|low)$/.test(l)).map((l) => l.replace(/[,;]+/g, '-')))];
export const PRIORITY = { high: 'High', medium: 'Medium', low: 'Low' };

// ---------- and back ----------
/** A file's text, also when Windows PowerShell wrote it (`>` there makes UTF-16). */
export function textOf(f) {
  const b = f.bytes;
  if (b?.[0] === 0xff && b[1] === 0xfe) return new TextDecoder('utf-16le').decode(b).replace(/^\uFEFF/, '');
  if (b?.[0] === 0xfe && b[1] === 0xff) return new TextDecoder('utf-16be').decode(b).replace(/^\uFEFF/, '');
  if (b?.[0] === 0x50 && b[1] === 0x4b) throw new Error(`${f.name} is an Excel file or a .zip: save it as CSV first`);
  return String(f.text ?? new TextDecoder().decode(b)).replace(/^\uFEFF/, '');
}
export const jsonOf = (f) => { try { return JSON.parse(textOf(f)); } catch (e) { if (/Excel file/.test(e.message)) throw e; throw new Error(`${f.name} is not JSON`); } };
/** CSV as rows of cells: quoted cells, doubled quotes, newlines in cells; commas, semicolons or tabs, whichever the header uses. */
export function csvRows(text) {
  text = String(text).replace(/^\uFEFF/, '');
  const count = { ',': 0, ';': 0, '\t': 0 };
  for (let i = 0, q = false; i < text.length && (q || text[i] !== '\n'); i++) { if (text[i] === '"') q = !q; else if (!q && text[i] in count) count[text[i]]++; }
  const sep = Object.keys(count).sort((a, b) => count[b] - count[a])[0], rows = [];
  let row = [], cell = '', quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) { if (c !== '"') cell += c; else if (text[i + 1] === '"') { cell += '"'; i++; } else quoted = false; }
    else if (c === '"' && !cell) quoted = true;
    else if (c === sep) { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = ''; }
    else cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows.filter((r) => r.some((x) => x.trim()));
}
const WONT = /^(won['’]?t[ -]?(do|fix)|not planned|cancell?ed|declined|duplicate|rejected|invalid|abandoned|removed|obsolete|cannot reproduce|not a bug|as designed|by design)$/i;
const DONE = /^(done|closed|completed?|finished|fixed|resolved|shipped|released|verified|merged|implemented|delivered)$/i;
const OPEN = /^(open|opened|new|to ?do|backlog|triage|not started|started|in progress|in review|active|reopened|ready|blocked|unresolved|doing|on hold|unstarted|proposed|approved|committed)$/i;
const words = (s) => String(s || '').split(',').map((x) => x.trim().toLowerCase()).filter(Boolean);
/** done, wontdo, open or '' (not a word we know) for a status name; the person's own words for them come first. */
export function stateWord(s, { done = '', wontdo = '' } = {}) {
  s = oneLine(s);
  if (!s) return '';
  if (words(wontdo).includes(s.toLowerCase())) return 'wontdo';
  if (words(done).includes(s.toLowerCase())) return 'done';
  return WONT.test(s) ? 'wontdo' : DONE.test(s) ? 'done' : OPEN.test(s) ? 'open' : '';
}
export const STATES = {
  done: { label: 'Statuses that mean done', value: '', help: 'only if yours aren\'t Done, Closed, Fixed…; commas between' },
  wontdo: { label: 'Statuses that mean won\'t do', value: '', help: 'only if yours aren\'t Canceled, Won\'t do…' },
};
/** The issues in a tracker's CSV export: { id, text, state, said, status }. Columns are found by name, comments wherever there are any. */
export function csvIssues(file, options = {}) {
  const [head, ...rows] = csvRows(textOf(file)), norm = (s) => String(s).toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
  if (!head || !rows.length) throw new Error(`${file.name}: no rows in it`);
  const names = head.map(norm), col = (...n) => n.map((k) => names.indexOf(k)).find((i) => i >= 0) ?? -1;
  const id = col('issuekey', 'key', 'iid', 'issueid', 'identifier', 'workitemid', 'taskid', 'cardid', 'id'), own = options.status ? names.indexOf(norm(options.status)) : -1;
  if (options.status && own < 0) throw new Error(`${file.name} has no column "${options.status}"; there is ${head.filter(Boolean).join(', ')}`);
  const status = own >= 0 ? [own] : ['resolution', 'status', 'state', 'statuscategory', 'taskstatus', 'section', 'sectioncolumn', 'list', 'listname', 'column'].map((n) => names.indexOf(n)).filter((i) => i >= 0);
  const gone = col('canceled', 'cancelled'), ended = col('completed', 'completedat', 'done', 'complete', 'closed', 'closedat', 'closedatutc', 'closeddate', 'resolved', 'completiondate', 'dateclosed');
  const comments = names.flatMap((n, i) => (['comment', 'comments', 'latestcomment', 'lastcomment'].includes(n) ? [i] : []));
  if (!status.length && ended < 0) throw new Error(`${file.name} has no Status or State column, so nothing says which issues are closed. ${'status' in options ? 'Name that column under "Status column" (--status)' : 'Export it with that column'}`);
  const yes = (v) => /\S/.test(v || '') && !/^(no|false|0|n|unchecked)$/i.test(v.trim());
  return rows.map((r) => {
    const said = comments.map((i) => r[i] || '').filter((s) => s.trim()).pop() || '', found = status.map((i) => stateWord(r[i], options)).filter(Boolean);
    const state = found.includes('wontdo') || (gone >= 0 && yes(r[gone]) && !found.includes('open')) ? 'wontdo' : found.includes('done') || (ended >= 0 && yes(r[ended]) && !found.includes('open')) ? 'done' : 'open';
    const name = (r[id] || '').trim(), cell = said.trim();
    // Jira writes a comment as "date;author;text"
    return { id: /^\d+$/.test(name) ? `#${name}` : name, text: r.join('\n'), state, said: said.replace(/^[^;\n]{6,40};[^;\n]*;\s*/, ''), status: found.length ? '' : status.map((i) => oneLine(r[i])).find(Boolean) || '' };
  });
}
// a comment as one line people can read on the next page: no quoted mail, pictures or markup comments, not a wall of text
function saidLine(s) {
  s = String(s || '').replace(/<!--[\s\S]*?-->/g, '').split('\n').filter((l) => !/^\s*>/.test(l)).join('\n').replace(/!\[[^\]]*\]\([^)]*\)/g, '');
  s = oneLine(s);
  return s.length > 400 ? `${s.slice(0, 399).trimEnd()}…` : s;
}
/**
 * The reply file for each review and round these issues are about (spec/reply.md): closed is "done: …", not planned "won't
 * do: …", an open one with a question as its last comment asks it, other open ones are left out. A reply file given with
 * them (the skeleton `next` writes) is filled in: what is already answered there stays.
 */
export function repliesFrom(issues, { given = [], review = '' } = {}) {
  const rounds = new Map(), out = [], note = [], then = [];
  let strange = 0;
  const at = (rv, rd) => { const k = `${rv}\n${rd}`; if (!rounds.has(k)) rounds.set(k, { review: rv, round: rd, refs: new Map() }); return rounds.get(k); };
  for (const x of issues) {
    const r = readRef(x.text);
    if (!r) { strange++; continue; }
    if (review && r.review !== review) continue;
    const said = saidLine(x.said);
    let state = x.state;
    if (state === 'done' && /^(won['’]?t (do|fix)|not (doing|planned))\b/i.test(said)) state = 'wontdo'; // closed as completed, but the comment says otherwise
    if (state === 'open' && /[?？]\s*$/.test(said)) state = 'question';
    const words = said.replace(/^(done|fixed|changed|won['’]?t (do|fix))\s*[:.,]\s*(?=\S)/i, '');
    const text = words || (state === 'wontdo' ? `closed as not planned${x.id ? ` (${x.id})` : ''}` : `closed${x.how || (x.id ? ` in ${x.id}` : '')}`);
    const list = at(r.review, r.round).refs;
    if (!list.has(r.ref)) list.set(r.ref, []);
    list.get(r.ref).push({ state, text, id: x.id || 'an issue' });
  }
  if (!rounds.size) throw new Error(issues.length ? `none of these ${issues.length} issues has a review reference${review ? ` for "${review}"` : ''}: export them with their descriptions` : 'no issues in this file');
  for (const g of rounds.values()) {
    const base = given.find((d) => (d.review || g.review) === g.review && (+d.round || g.round) === g.round), byKey = new Map(), n = { done: 0, wontdo: 0, question: 0 }, open = [], again = [], kept = [];
    for (const [ref, list] of g.refs) {
      const best = ['done', 'question', 'open', 'wontdo'].map((s) => list.find((x) => x.state === s)).find(Boolean); // the same note filed twice: a duplicate closed doesn't close it
      if (best.state in n) n[best.state]++; else open.push(best.id);
      if (ref.startsWith('again/')) { if (best.state !== 'open') again.push(`${ref.slice(6)} (${best.text})`); continue; }
      const key = ref.startsWith('picture#') ? ref : ref.replace(/#(note|timing)\d+$/, '#$1');
      if (!byKey.has(key)) byKey.set(key, []);
      byKey.get(key).push(best);
    }
    const replies = {};
    for (const [key, list] of byKey) { // an option's note is one answer, however many lines (and issues) it had
      const ask = list.find((x) => x.state === 'question'), done = list.filter((x) => x.state === 'done'), wont = list.filter((x) => x.state === 'wontdo');
      if (ask) replies[key] = { status: 'question', text: ask.text };
      else if (list.some((x) => x.state === 'open')) continue;
      else if (!done.length) replies[key] = `won't do: ${[...new Set(wont.map((x) => x.text))].join('; ')}`;
      else replies[key] = `done: ${[...new Set(done.map((x) => x.text))].join('; ')}${wont.length ? `. Won't do: ${[...new Set(wont.map((x) => x.text))].join('; ')}` : ''}`;
    }
    const was = base?.replies || {}, isSaid = (v) => (typeof v === 'object' && v ? v.text : String(v ?? '').trim());
    for (const [k, v] of Object.entries(was)) { if (isSaid(v)) { if (k in replies) kept.push(k); replies[k] = v; } }
    const doc = { format: 'betterartifacts.reply/1.0', ...(base || {}), review: g.review, round: g.round, message: base?.message || '', replies: { ...was, ...replies } };
    if (Object.keys(replies).length) out.push({ name: new Set([...rounds.values()].map((x) => x.review)).size > 1 ? `${g.review.replace(/[^\p{L}\p{N}_-]+/gu, '-')}/reply.r${g.round}.json` : `reply.r${g.round}.json`, text: `${JSON.stringify(doc, null, 1)}\n`, ...(base ? {} : { fresh: true }) });
    const empty = Object.values(doc.replies).filter((v) => !isSaid(v)).length;
    then.push(`${base ? '' : `Put it beside the review.json of round ${g.round + 1} of "${g.review}". `}Read the answers${empty ? `, write the ${empty} that ${empty > 1 ? 'are' : 'is'} still empty (an empty one shows as "no answer yet")` : ''}, then build the round: betterartifacts build <review.json> <out-folder>`);
    note.push(`${g.review}, round ${g.round}: ${n.done} done, ${n.wontdo} won't do, ${n.question} asking something, ${open.length} still open${open.length ? ` (${open.slice(0, 8).join(', ')}${open.length > 8 ? '…' : ''}) and left out` : ''}.`);
    if (kept.length) note.push(`Kept your own answer on ${kept.join(', ')}.`);
    if (again.length) note.push(`About the round before, so with no place of its own in this reply: ${again.join('; ')}. Say it in "message" if they should know.`);
  }
  if (strange) note.push(`${strange} other issue${strange > 1 ? 's have' : ' has'} no review reference and ${strange > 1 ? 'were' : 'was'} skipped.`);
  const odd = [...new Set(issues.map((x) => x.status).filter(Boolean))];
  if (odd.length) note.push(`Read as still open: ${odd.slice(0, 6).map((s) => `"${s}"`).join(', ')}. If one means done, add it to the statuses that mean done (--done "${odd[0]}").`);
  if (!out.length) throw new Error(`${note.join(' ')} Nothing to answer yet`);
  return { files: out, say: note, then };
}
/** The reply files among the given ones, and the rest. */
export function splitReplies(files) {
  const given = [], rest = [];
  for (const f of files) {
    let d = null;
    if (/\.json$/i.test(f.name)) { try { d = JSON.parse(textOf(f)); } catch { /* the app's own reader says what is wrong with it */ } }
    if (d && !Array.isArray(d) && (/^betterartifacts\.reply\//.test(d.format || '') || (d.replies && !d.options))) given.push(d); else rest.push(f);
  }
  if (!rest.length) throw new Error('add the file the tracker exported');
  return { given, rest };
}
export const csvReplies = ({ files, options }) => {
  const { given, rest } = splitReplies(files);
  return repliesFrom(rest.flatMap((f) => csvIssues(f, options)), { given, review: options.review });
};
export const REVIEW = { label: 'Only this review', value: '', help: 'its id, when the file has several' };
export const NEXT = 'Start the next round first (betterartifacts next), and give the reply file it wrote (reply.r1.json for round 1) with this one: the answers go into it, and what you wrote yourself stays.';
export const OPEN_IT = 'One reviewer? The reply file also opens on that round\'s own page, with Open file: each answer shows under its note.';
