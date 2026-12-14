// Review Format 1.0: which document a JSON file is, which version, whether it is valid, and how to bring an
// older file up to date. The rules are in spec/; the schemas in schemas/. No dependencies, no network.
//
//   node tools/format.mjs validate <file.json | folder>...   check files against the schemas (exit 1 on errors)
//   node tools/format.mjs migrate <file.json>... [--dry]      add the "format" field to files written before 1.0
import { readFileSync, writeFileSync, readdirSync, statSync, renameSync } from 'node:fs';
import { join, dirname, relative } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { validate } from './schema.mjs';

const here = dirname(fileURLToPath(import.meta.url));
export const KINDS = ['review', 'feedback', 'reply'];
export const VERSION = '1.0';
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
  if (f) return f.kind;
  if (Array.isArray(doc.options)) return 'review';
  if (doc.options && typeof doc.options === 'object') return 'feedback';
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
      if (f.minor > 0) warnings.push(`format version ${version} is newer than ${VERSION}: fields this reader does not know are ignored`);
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

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [cmd, ...args] = process.argv.slice(2);
  const dry = args.includes('--dry'), paths = args.filter((a) => !a.startsWith('--'));
  const usage = 'usage: node tools/format.mjs validate <file.json | folder>...  |  migrate <file.json>... [--dry]';
  if (!['validate', 'migrate'].includes(cmd) || !paths.length) { console.error(usage); process.exit(2); }
  let bad = 0;
  const files = paths.flatMap((p) => { try { return jsonFiles(p); } catch (e) { console.error(`${p}: ${e.message}`); bad++; return []; } });
  for (const { file, found } of files) {
    const rel = relative(process.cwd(), file) || file;
    let text, doc;
    try { text = readFileSync(file, 'utf8'); doc = JSON.parse(text); } catch (e) { console.log(`${rel}: not JSON: ${e.message}`); bad++; continue; }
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
