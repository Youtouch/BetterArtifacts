// Review Format 1.0: which document a JSON file is, which version, whether it is valid, and how to bring an
// older file up to date. The rules are in spec/; the schemas in schemas/. No dependencies, no network.
//
//   node tools/format.mjs validate <file.json | folder>...   check files against the schemas (exit 1 on errors)
//   node tools/format.mjs migrate <file.json>... [--dry]      add the "format" field to files written before 1.0
//   node tools/format.mjs summary <file.json>                  what a reader gets out of it, as one JSON line (conformance/)
import { readFileSync, writeFileSync, readdirSync, statSync, renameSync } from 'node:fs';
import { join, dirname, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { validate } from './schema.mjs';
import { ran } from './say.mjs';
import { readText } from './text.mjs';

const here = dirname(fileURLToPath(import.meta.url));
export const KINDS = ['review', 'feedback', 'reply', 'session'];
export const VERSION = '1.0';
// The newest minor this reader knows: 1.1 added hints and choice names in token strings, 1.2 marks that cover a
// stretch of time, 1.3 the reviewer's decision (spec/CHANGELOG.md).
export const READS = '1.3';
export const formatId = (kind) => `betterartifacts.${kind}/${VERSION}`;

let cache;
export function schemas() {
  cache ||= Object.fromEntries(KINDS.map((k) => [k, JSON.parse(readFileSync(join(here, '..', 'schemas', `${k}.schema.json`), 'utf8'))]));
  return cache;
}

// "betterartifacts.feedback/1.2" -> { kind: 'feedback', major: 1, minor: 2 }; anything else -> null
export function parseFormat(s) {
  const m = /^betterartifacts\.([a-z]+)\/(\d+)\.(\d+)$/.exec(String(s ?? ''));
  return m ? { kind: m[1], major: +m[2], minor: +m[3] } : null;
}

// A file from a database or a tool can come wrapped ({ data: {...} }, { value }, { doc }): unwrap it.
export const unwrap = (x) => (x && typeof x === 'object' && !Array.isArray(x) && !x.format && !x.review && !x.options && !x.replies && (x.data || x.value || x.doc)
  ? unwrap(x.data || x.value || x.doc) : x);

// Which document this is. With "format", that says it; before 1.0, the shape says it (spec/README.md, "Telling the documents apart").
export function kindOf(doc) {
  doc = unwrap(doc);
  if (!doc || typeof doc !== 'object' || Array.isArray(doc)) return null;
  const f = parseFormat(doc.format);
  if (f) return KINDS.includes(f.kind) ? f.kind : null;
  if (Array.isArray(doc.options)) return 'review';
  if (doc.options && typeof doc.options === 'object') return 'feedback';
  if (doc.review && (doc.text || doc.set)) return 'review'; // these two need no options
  if (['replies', 'message', 'notes', 'decision'].some((k) => k in doc)) return 'reply';
  return null;
}

// { kind, version, errors: [text], warnings: [text] }. errors empty = valid.
export function check(doc, kind) {
  doc = unwrap(doc);
  const errors = [], warnings = [];
  const k = kind || kindOf(doc);
  if (!k) return { kind: null, version: null, errors: ['not a review.json, feedback document or reply file'], warnings };
  let version = VERSION;
  if (doc.format != null) {
    const f = parseFormat(doc.format);
    if (!f) errors.push(`format "${doc.format}" is not betterartifacts.<review|feedback|reply>/<major>.<minor>`);
    else {
      version = `${f.major}.${f.minor}`;
      if (!KINDS.includes(f.kind)) errors.push(`format "${doc.format}": unknown document "${f.kind}"`);
      else if (kind && f.kind !== kind) errors.push(`format says ${f.kind}, but this was read as ${kind}`);
      if (f.major !== 1) { errors.push(`format version ${version}: this reader reads version 1 only`); return { kind: k, version, errors, warnings }; }
      if (f.minor > +READS.split('.')[1]) warnings.push(`format version ${version} is newer than ${READS}: fields this reader does not know are ignored`);
    }
  } else warnings.push(`no "format" field: read as ${formatId(k)} (node tools/format.mjs migrate adds it)`);
  if (KINDS.includes(k)) for (const e of validate(schemas()[k], doc)) errors.push(`${e.path || '(top)'} ${e.message}`);
  return { kind: k, version, errors, warnings };
}

// The same document with "format" first. Nothing else changes: 1.0 is the format files already had.
export function migrate(doc, kind) {
  doc = unwrap(doc);
  const k = kind || kindOf(doc);
  if (!k) throw new Error('not a review.json, feedback document or reply file');
  if (doc.format != null) {
    const f = parseFormat(doc.format);
    if (!f || f.major !== 1) throw new Error(`format "${doc.format}" is not one this tool can migrate`);
    return doc;
  }
  const { format, ...rest } = doc;
  return { format: formatId(k), ...rest };
}

// [{ file, found }]: found = picked up from a folder (then JSON that is none of the three documents is skipped)
// What a reader got out of a document, in the shape the conformance suite compares (conformance/README.md).
// Any reader in any language can print the same summary and be checked by conformance/run.mjs.
export function replyStatusOf(v) {
  if (v && typeof v === 'object') return ['done', 'question', 'wontdo', 'answered'].includes(v.status) ? v.status : 'answered';
  const t = String(v ?? '').trim();
  if (/^done\s*:/i.test(t)) return 'done';
  if (/^won'?t do\s*:/i.test(t)) return 'wontdo';
  if (/\?$/.test(t)) return 'question';
  return 'answered';
}
// Since 1.3: { on: { replies, resolved, pinned, reactions, assigned } } for what the document says about notes; a merged one's threads by their mark.
function teamSummary(doc) {
  const out = {}, put = (on, k, v) => { (out[on] ||= {})[k] = v; };
  for (const e of Array.isArray(doc.team) ? doc.team : []) {
    if (!e || typeof e.on !== 'string') continue;
    if (Array.isArray(e.replies) && e.replies.length) put(e.on, 'replies', (out[e.on]?.replies || 0) + e.replies.length);
    if (typeof e.resolved?.done === 'boolean') put(e.on, 'resolved', e.resolved.done);
    if (typeof e.pinned?.done === 'boolean') put(e.on, 'pinned', e.pinned.done);
    if (typeof e.assigned?.to === 'string') put(e.on, 'assigned', e.assigned.to);
    if (Array.isArray(e.reactions) && e.reactions.length) put(e.on, 'reactions', Object.fromEntries([...new Set(e.reactions)].sort().map((y) => [y, 1])));
  }
  for (const [id, f] of Object.entries(doc.options || {})) for (const m of f.marks || []) {
    if (Array.isArray(m.thread) && m.thread.length) put(`${id}#${m.n}`, 'replies', m.thread.length);
    if (m.resolved) put(`${id}#${m.n}`, 'resolved', true);
    if (m.pinned) put(`${id}#${m.n}`, 'pinned', true);
    if (typeof m.assigned?.to === 'string') put(`${id}#${m.n}`, 'assigned', m.assigned.to);
    if (m.reactions && typeof m.reactions === 'object') put(`${id}#${m.n}`, 'reactions', Object.fromEntries(Object.keys(m.reactions).sort().map((y) => [y, m.reactions[y].length])));
  }
  return out;
}
export function summary(raw) {
  const doc = unwrap(raw), r = check(raw);
  const out = { kind: r.kind, version: r.errors.length && !r.kind ? null : r.version, valid: r.errors.length === 0 };
  if (!out.valid) return out;
  if (r.kind === 'review') {
    out.options = (doc.options || []).map((o) => o.id);
    const items = Array.isArray(doc.set) ? doc.set : doc.set?.items || [];
    out.set = items.map((x) => (typeof x === 'string' ? x : x.file || x.id || x.label || x.after || x.before || x.image));
    const texts = Array.isArray(doc.text) ? doc.text : Array.isArray(doc.text?.files) ? doc.text.files : doc.text ? [doc.text] : [];
    out.text = texts.map((x) => (typeof x === 'string' ? x : x.file || x.path));
    out.tokens = Object.keys(doc.tokens || {}).sort();
    out.print = doc.print ? [doc.print.width, doc.print.height, doc.print.unit || 'mm', doc.print.bleed || 0] : null;
    out.checklist = ((Array.isArray(doc.checklist) ? doc.checklist : doc.checklist?.items) || []).map((x) => (typeof x === 'string' ? x : x.text));
  } else if (r.kind === 'feedback') {
    out.pick = doc.pick ?? null;
    out.approval = ['approved', 'approved-with-changes', 'changes-required'].includes(doc.approval) ? doc.approval : null;
    out.print = Object.fromEntries(Object.entries(doc.options).flatMap(([id, f]) => (f.marks || []).filter((m) => Array.isArray(m.print?.at)).map((m) => [`${id}#${m.n}`, m.print.at])));
    const refs = [], spans = {}, voice = [], images = {}, priority = {}, tags = {};
    for (const [id, f] of Object.entries(doc.options)) {
      for (const m of f.marks || []) { refs.push(`${id}#${m.n}`); if (Array.isArray(m.span)) spans[`${id}#${m.n}`] = m.span; if (typeof m.voice?.audio === 'string') voice.push(`${id}#${m.n}`); if (Array.isArray(m.images) && m.images.length) images[`${id}#${m.n}`] = m.images.length; if (['high', 'medium', 'low'].includes(m.priority)) priority[`${id}#${m.n}`] = m.priority; if (Array.isArray(m.tags) && m.tags.length) tags[`${id}#${m.n}`] = [...m.tags].map(String).sort(); }
      if (f.retime?.edits?.length) refs.push(`${id}#timing`);
      if (f.note) refs.push(`${id}#note`);
    }
    if (doc.overall) refs.push('overall');
    out.refs = refs.sort();
    out.spans = spans;
    if (typeof doc.voice?.audio === 'string') voice.push('overall');
    out.voice = voice.sort();
    if (Array.isArray(doc.images) && doc.images.length) images.overall = doc.images.length;
    out.images = images;
    out.priority = priority;
    out.setup = !!(doc.setup && typeof doc.setup === 'object' && !Array.isArray(doc.setup));
    out.tags = tags;
    out.measured = Object.fromEntries(Object.entries(doc.options).flatMap(([id, f]) => (f.marks || []).filter((m) => typeof m.measure?.text === 'string').map((m) => [`${id}#${m.n}`, m.measure.text])));
    out.widths = Object.fromEntries(Object.entries(doc.options).flatMap(([id, f]) => (f.marks || []).filter((m) => Number.isInteger(m.width)).map((m) => [`${id}#${m.n}`, m.width])));
    out.team = teamSummary(doc);
    out.also = Object.fromEntries(Object.entries(doc.options).flatMap(([id, f]) => (f.marks || []).filter((m) => m.also && typeof m.also === 'object').map((m) => [`${id}#${m.n}`, { ...(m.also.options ? { options: [...m.also.options].sort() } : {}), ...(m.also.times ? { times: m.also.times } : {}) }])));
    out.element = Object.fromEntries(Object.entries(doc.options).flatMap(([id, f]) => (f.marks || []).filter((m) => m.element && typeof m.element === 'object').map((m) => [`${id}#${m.n}`, m.element.selector])));
    out.words = Object.fromEntries(Object.entries(doc.options).flatMap(([id, f]) => (f.marks || []).filter((m) => m.words && typeof m.words === 'object').map((m) => [`${id}#${m.n}`, [m.words.from, m.words.to]])));
    out.text = (doc.text?.files || []).map((x) => x.file);
    out.passages = Object.fromEntries(Object.entries(doc.options).flatMap(([id, f]) => (f.marks || []).filter((m) => m.passage && typeof m.passage === 'object').map((m) => [`${id}#${m.n}`, [m.passage.file, m.passage.line[0], m.passage.quote, m.passage.to ?? null]])));
    out.retime = Object.fromEntries(Object.entries(doc.options).filter(([, f]) => f.retime?.edits?.length).map(([id, f]) => [id, f.retime.edits.map((e) => e.do)]));
    out.set = Object.fromEntries((doc.set?.items || []).map((x) => [x.id, x.verdict ?? null]));
    out.checklist = Object.fromEntries((doc.checklist?.items || []).map((x) => [x.id, x.verdict ?? null]));
    out.accepted = Object.fromEntries(Object.entries(doc.options).filter(([, f]) => Array.isArray(f.accepted)).map(([id, f]) => [id, [...f.accepted].sort()]));
    out.apply = doc.apply ? { option: doc.apply.option, set: Object.fromEntries(doc.apply.set.map((x) => [x.token, x.value])) } : null;
  } else if (r.kind === 'reply') {
    out.replies = Object.fromEntries(Object.entries(doc.replies || {}).map(([k, v]) => [k, replyStatusOf(v)]));
  } else if (r.kind === 'session') {
    out.pages = doc.pages.map((p) => `${p.review} r${p.round}`);
  }
  return out;
}

// The file's text with "format" put first, every other byte as it was (so compact review.json files stay compact).
// A wrapped document ({ data: {...} }) is written unwrapped.
export function migrateText(text, format) {
  const doc = JSON.parse(text);
  if (unwrap(doc) !== doc) return JSON.stringify({ format, ...unwrap(doc) }, null, 1) + '\n';
  const m = /^(\s*\{)(\s*)(?=")/.exec(text);
  if (!m) return JSON.stringify({ format, ...doc }, null, 1) + '\n';
  const sep = m[2] ? m[2] : '', colon = /^\s*\{\s*"[^"]*": /.test(text) ? ': ' : ':';
  return m[1] + sep + `"format"${colon}${JSON.stringify(format)},` + (sep || '') + text.slice(m[0].length);
}

const jsonFiles = (p, found = false) => (statSync(p).isDirectory()
  ? readdirSync(p).sort().flatMap((n) => (n === 'node_modules' || n.startsWith('.') ? [] : jsonFiles(join(p, n), true)))
  : !found || p.endsWith('.json') ? [{ file: p, found }] : []);

if (ran(import.meta.url)) {
  const [cmd, ...args] = process.argv.slice(2);
  if (cmd === 'summary') {
    let doc;
    try { doc = JSON.parse(readText(args[0])); } catch { doc = null; }
    console.log(JSON.stringify(summary(doc)));
    process.exit(0);
  }
  const dry = args.includes('--dry'), paths = args.filter((a) => !a.startsWith('--'));
  const usage = 'usage: node tools/format.mjs validate <file.json | folder>...  |  migrate <file.json>... [--dry]  |  summary <file.json>';
  if (!['validate', 'migrate'].includes(cmd) || !paths.length) { console.error(usage); process.exit(2); }
  let bad = 0;
  const files = paths.flatMap((p) => { try { return jsonFiles(p); } catch (e) { console.error(`${p}: ${e.message}`); bad++; return []; } });
  for (const { file, found } of files) {
    const rel = relative(process.cwd(), file) || file;
    let text, doc;
    try { text = readText(file); doc = JSON.parse(text); } catch (e) { console.log(`${rel}: not JSON: ${e.message}`); bad++; continue; }
    if (cmd === 'validate') {
      if (!kindOf(doc) && found) continue; // other JSON in a folder (package.json, data): not ours
      const r = check(doc);
      for (const w of r.warnings) console.log(`${rel}: warn: ${w}`);
      for (const e of r.errors) console.log(`${rel}: error: ${e}`);
      if (r.errors.length) bad++;
      else console.log(`${rel}: ok (${r.kind} ${r.version})`);
    } else {
      try {
        const next = migrate(doc);
        if (next === unwrap(doc)) { console.log(`${rel}: already has format ${next.format}`); continue; }
        const r = check(next);
        if (r.errors.length) { console.log(`${rel}: has format now, but is not valid:\n  ${r.errors.join('\n  ')}`); bad++; }
        if (!dry) {
          writeFileSync(file + '.tmp', migrateText(text, next.format));
          renameSync(file + '.tmp', file);
        }
        console.log(`${rel}: ${dry ? 'would add' : 'added'} format ${next.format}`);
      } catch (e) { console.log(`${rel}: ${e.message}`); bad++; }
    }
  }
  process.exit(bad ? 1 : 0);
}
