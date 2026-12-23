#!/usr/bin/env node
// Notes to and from the apps people already work in (connect/):
//   node tools/connect.mjs                                          what there is
//   node tools/connect.mjs export <feedback.json...> --to premiere [--option b] [--fps 24] [--out file]
//        [--picture page.html]                                     what to draw on, for the ones that draw
//   node tools/connect.mjs import <app> <files...> [--out folder]
//   node tools/connect.mjs template [out.html]                      an empty review page for add-ons to fill in (connect/apps/)
//   node tools/connect.mjs page [out.html]                          the same as one web page, for people without Node
// It writes files and nothing else: no app is called and nothing is uploaded.
import { readFileSync, writeFileSync, readdirSync, existsSync, statSync, mkdirSync } from 'node:fs';
import { join, dirname, relative, resolve, basename } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { allNotes, timedNotes, timedOption, optionLabel, feedbackOf } from '../connect/notes.mjs';
import { generatorTag } from './version.mjs';
import { specToHtml } from './review.mjs';
import { decodePng, isPng } from '../connect/png.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..'), dir = join(root, 'connect');
const ORDER = ['Video', 'Sound', 'Art', 'Design', 'Trackers', 'Code'];
const names = (way) => (existsSync(join(dir, way)) ? readdirSync(join(dir, way)).filter((f) => f.endsWith('.mjs')).sort() : []);
/** Every connection of one kind ('to' or 'from'), in the order of the list. */
export async function connections(way) {
  const all = await Promise.all(names(way).map(async (f) => (await import(pathToFileURL(join(dir, way, f)).href)).default));
  return all.sort((a, b) => ORDER.indexOf(a.group) - ORDER.indexOf(b.group) || a.name.localeCompare(b.name));
}
const slug = (s) => String(s || 'review').replace(/[^\w-]+/g, '-').replace(/^-+|-+$/g, '');

/** A picture's bytes as pixels, for connections that draw on one (`extra` in connect/README.md). */
export async function pixels(bytes, name = 'the picture') {
  if (isPng(bytes)) return decodePng(bytes);
  throw new Error(`${name}: the command line reads .png. Save it as one, or use the connections page, which reads every picture a browser shows`);
}
/** What a connection writes for these feedback documents: { file, text | bytes, say }. `ready`: what its own prepare() gave. */
export function exportNotes(app, docs, { option, options = {}, ready } = {}) {
  docs = docs.map(feedbackOf);
  const d = docs[0], given = Object.fromEntries(Object.entries(app.options || {}).map(([k, o]) => [k, options[k] ?? o.value]));
  const say = [];
  let notes, label = '';
  if (app.takes === 'timed') {
    const { ids, option: guess } = timedOption(docs);
    if (option && !docs.some((x) => x.options?.[option])) throw new Error(`no option "${option}" here; there is ${[...new Set(docs.flatMap((x) => Object.keys(x.options)))].join(', ')}`);
    if (!ids.length) throw new Error('no note here has a time. Notes get one on pages with a play bar');
    option ||= guess;
    if (!option) throw new Error(`notes on options ${ids.join(', ')}: each is its own cut, so choose one`);
    notes = timedNotes(docs, option);
    if (!notes.length) throw new Error(`no note on option ${option} has a time; ${ids.join(', ')} ${ids.length > 1 ? 'have' : 'has'}`);
    label = optionLabel(docs, option);
    const rest = ids.filter((x) => x !== option);
    if (rest.length) say.push(`Options ${rest.join(', ')} have notes with a time too: each is a file of its own.`);
  } else {
    notes = allNotes(docs, { all: !!(app.all || options.all) });
    if (!notes.length) throw new Error('nothing here asks for a change');
  }
  const title = `${d.title || d.review}${label ? ` ${label}` : ''}`;
  const r = app.write({ docs, notes, option, label, title, options: given, ready });
  return { file: r.file || `${slug(d.review)}-r${d.round}${option && app.takes === 'timed' ? `-${slug(option)}` : ''}.${app.id}.${app.ext}`, text: r.text, bytes: r.bytes, count: notes.length, say: [...(r.say || []), ...say] };
}

/* The page: every module in connect/ in one HTML file. The bundler knows only the forms connect/README.md asks for. */
export function bundle(files) {
  const done = new Set(), out = [];
  const add = (path) => {
    if (done.has(path)) return;
    done.add(path);
    const names = [];
    let src = readFileSync(path, 'utf8');
    if (/^import (?!\{)/m.test(src) || /from ['"]node:/.test(src)) throw new Error(`${relative(root, path)}: only "import { … } from './file.mjs'" works in the page`);
    src = src.replace(/^import \{([^}]*)\} from '([^']+)';?[ \t]*$/gm, (_, what, from) => {
      const p = resolve(dirname(path), from);
      add(p);
      return `const {${what.replace(/ as /g, ': ')}} = M[${JSON.stringify(relative(dir, p).split('\\').join('/'))}];`;
    });
    src = src.replace(/^export default /m, 'X.default = ')
      .replace(/^export (async function\*?|function\*?|const|let|class) (\w+)/gm, (_, k, n) => { names.push(n); return `${k} ${n}`; });
    if (/^export /m.test(src)) throw new Error(`${relative(root, path)}: an export the page's bundler can't read`);
    out.push(`/* ${relative(root, path)} */\nM[${JSON.stringify(relative(dir, path).split('\\').join('/'))}] = (() => { const X = {};\n${src}\nreturn Object.assign(X, { ${names.join(', ')} }); })();`);
  };
  files.forEach(add);
  return `const M = {};\n${out.join('\n')}`;
}
export function connectPage() {
  const all = ['to', 'from'].flatMap((w) => names(w).map((f) => join(dir, w, f)));
  const js = bundle([join(dir, 'notes.mjs'), ...all]).replace(/<\/script/gi, '<\\/script').replace(/<!--/g, '<\\!--');
  // the empty review page travels inside as text, so "Into a review" gives a finished page
  const empty = JSON.stringify(pageTemplate()).replace(/</g, '\\u003c');
  return generatorTag(readFileSync(join(dir, 'page.html'), 'utf8').replace('/*CONNECT*/', () => `${js}\nconst ORDER = ${JSON.stringify(ORDER)};`).replace('/*RK-TEMPLATE*/', () => empty));
}

/** The kit with two empty slots, for apps that make a review page themselves by filling them in (connect/apps/review_page.py). */
export function pageTemplate() {
  const mark = '__RK_SLOT__';
  return specToHtml({ title: 'RK-TITLE', review: mark, search: 'A review page made from inside another app.' }, 'inline', { [mark]: mark })
    .replace(/(<script type="application\/json" id="rk-config">\n)[\s\S]*?(\n<\/script>)/, '$1/*RK-CONFIG*/$2')
    .replace(/(<script type="application\/json" id="rk-files">\n)[\s\S]*?(\n<\/script>)/, '$1/*RK-FILES*/$2');
}

async function main(argv) {
  const [cmd, ...args] = argv;
  const flag = (n) => { const i = args.indexOf(`--${n}`); return i >= 0 ? args.splice(i, 2)[1] : undefined; };
  const fail = (m) => { console.error(m); process.exit(1); };
  if (cmd === 'page' || cmd === 'template') {
    const out = args[0] || (cmd === 'page' ? 'connect.html' : 'template.html'), html = cmd === 'page' ? connectPage() : pageTemplate();
    mkdirSync(dirname(resolve(out)), { recursive: true });
    writeFileSync(out, html);
    return console.log(`built ${relative(process.cwd(), resolve(out))} (${Math.round(html.length / 1024)} KB, one file)`);
  }
  if (cmd === 'export' || cmd === 'import') {
    const list = await connections(cmd === 'export' ? 'to' : 'from');
    const id = cmd === 'export' ? flag('to') : args.shift(), app = list.find((x) => x.id === id);
    const usage = cmd === 'export' ? 'usage: betterartifacts export <feedback.json...> --to <app> [--option b] [--out file]' : 'usage: betterartifacts import <app> <files...> [--out folder]';
    if (!app) fail(`${id ? `no connection "${id}"` : usage}\n${list.map((x) => `  ${x.id.padEnd(14)}${x.name}: ${x.what}`).join('\n')}`);
    const out = flag('out'), option = flag('option'), options = {};
    if (cmd === 'export') { const i = args.indexOf('--all'); if (i >= 0) { args.splice(i, 1); options.all = true; } }
    for (const k of Object.keys(app.options || {})) { const v = flag(k); if (v !== undefined) options[k] = v; }
    const extras = [];
    for (let v; app.extra && (v = flag(app.extra.id)) !== undefined;) extras.push(v);
    const odd = args.find((a) => a.startsWith('--'));
    if (odd) fail(`${odd}: ${app.name} takes ${[...Object.entries(app.options || {}).map(([k, o]) => `--${k} (${o.label}, ${o.value})`), ...(app.extra ? [`--${app.extra.id} <file> (${app.extra.label})`] : [])].join(', ') || 'no options'}`);
    if (!args.length) fail(usage);
    try {
      if (cmd === 'export') {
        const docs = args.flatMap((f) => (statSync(f).isDirectory() ? readdirSync(f).filter((n) => /\.feedback\.json$/i.test(n)).sort().map((n) => join(f, n)) : [f]))
          .map((f) => { try { return JSON.parse(readFileSync(f, 'utf8')); } catch (e) { throw new Error(`${f}: ${e.message}`); } });
        const ready = app.prepare && await app.prepare({ docs: docs.map(feedbackOf), files: extras.map((f) => ({ name: basename(f), bytes: new Uint8Array(readFileSync(f)) })), picture: pixels });
        const r = exportNotes(app, docs, { option, options, ready }), dest = out || r.file;
        if (dest === '-') return process.stdout.write(r.text ?? Buffer.from(r.bytes));
        mkdirSync(dirname(resolve(dest)), { recursive: true });
        writeFileSync(dest, r.text ?? r.bytes);
        console.log(`${r.count} note${r.count === 1 ? '' : 's'} for ${app.name} in ${relative(process.cwd(), resolve(dest))}`);
        for (const s of r.say) console.log(`note: ${s}`);
        app.how.forEach((s, i) => console.log(`${i + 1}. ${s}`));
      } else {
        const files = args.map((f) => { const b = readFileSync(f); return { name: basename(f), bytes: new Uint8Array(b), text: b.toString('utf8') }; });
        const r = await app.read({ files, options: Object.fromEntries(Object.entries(app.options || {}).map(([k, o]) => [k, options[k] ?? o.value])) });
        const dest = out || '.';
        for (const f of r.files) { const p = join(dest, f.name); mkdirSync(dirname(resolve(p)), { recursive: true }); writeFileSync(p, f.text ?? f.bytes); console.log(`wrote ${relative(process.cwd(), resolve(p))}`); }
        for (const s of r.say || []) console.log(`note: ${s}`);
        (app.how || []).forEach((s, i) => console.log(`${i + 1}. ${s}`));
      }
    } catch (e) { fail(`error: ${e.message}`); }
    return;
  }
  for (const [way, head] of [['to', 'Notes out:   betterartifacts export <feedback.json...> --to <app>'], ['from', 'Notes in:    betterartifacts import <app> <files...>']]) {
    const list = await connections(way);
    if (!list.length) continue;
    console.log(head);
    let g = '';
    for (const x of list) { if (x.group !== g) console.log(`  ${g = x.group}`); console.log(`    ${x.id.padEnd(14)}${x.name}: ${x.what}`); }
    console.log('');
  }
  console.log('Without Node: https://youtouch.github.io/BetterArtifacts/connect.html does the same in a browser. Guides: docs/connect/');
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main(process.argv.slice(2));
