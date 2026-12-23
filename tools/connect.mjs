#!/usr/bin/env node
// Notes to and from the apps people already work in (connect/):
//   node tools/connect.mjs                                          what there is
//   node tools/connect.mjs export <feedback.json...> --to premiere [--option b] [--fps 24] [--out file]
//        [--picture page.html]                                     what to draw on, for the ones that draw
//        (add the review.json to the files for --to css and design-tokens: it knows each value's unit)
//   node tools/connect.mjs import <app> <files...> [--out folder]
//   node tools/connect.mjs template [out.html]                      an empty review page for add-ons to fill in (connect/apps/)
//   node tools/connect.mjs page [out.html]                          the same as one web page, for people without Node
// It writes files and nothing else: no app is called and nothing is uploaded.
import { readFileSync, writeFileSync, readdirSync, existsSync, statSync, mkdirSync } from 'node:fs';
import { join, dirname, relative, resolve, basename } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { exportNotes, gather } from '../connect/run.mjs';
import { generatorTag } from './version.mjs';
import { specToHtml } from './review.mjs';
import { withLast } from './last-round.mjs';
import { decodePng, isPng } from '../connect/png.mjs';
import { ME, guide, ran } from './say.mjs';

export { exportNotes };
const root = join(dirname(fileURLToPath(import.meta.url)), '..'), dir = join(root, 'connect');
const ORDER = ['Video', 'Sound', 'Art', 'Design', 'Trackers', 'Code'];
const names = (way) => (existsSync(join(dir, way)) ? readdirSync(join(dir, way)).filter((f) => f.endsWith('.mjs')).sort() : []);
/** Every connection of one kind ('to' or 'from'), in the order of the list. */
export async function connections(way) {
  const all = await Promise.all(names(way).map(async (f) => (await import(pathToFileURL(join(dir, way, f)).href)).default));
  return all.sort((a, b) => ORDER.indexOf(a.group) - ORDER.indexOf(b.group) || a.name.localeCompare(b.name));
}

/** A picture's bytes as pixels, for connections that draw on one (`extra` in connect/README.md). */
export async function pixels(bytes, name = 'the picture') {
  if (isPng(bytes)) return decodePng(bytes);
  throw new Error(`${name}: the command line reads .png. Save it as one, or use the connections page, which reads every picture a browser shows`);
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
  const js = bundle([join(dir, 'run.mjs'), ...all]).replace(/<\/script/gi, '<\\/script').replace(/<!--/g, '<\\!--');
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

const typed = (s) => s.replace(/(^|[^\w/])betterartifacts (?=[a-z])/g, `$1${ME} `); // the page prints these too, and knows no npx
async function main(argv) {
  const [cmd, ...args] = argv;
  const fail = (m) => { console.error(m); process.exit(1); };
  const flag = (n) => { const i = args.indexOf(`--${n}`); if (i < 0) return undefined; const v = args.splice(i, 2)[1]; if (n !== 'to' && (v === undefined || v.startsWith('--'))) fail(`error: --${n} needs a value`); return v; };
  if (cmd === 'page' || cmd === 'template') {
    const out = args[0] || (cmd === 'page' ? 'connect.html' : 'template.html'), html = cmd === 'page' ? connectPage() : pageTemplate();
    mkdirSync(dirname(resolve(out)), { recursive: true });
    writeFileSync(out, html);
    return console.log(`built ${relative(process.cwd(), resolve(out))} (${Math.round(html.length / 1024)} KB, one file)`);
  }
  if (cmd === 'export' || cmd === 'import') {
    const list = await connections(cmd === 'export' ? 'to' : 'from');
    const help = ['--help', '-h'].some((h) => { const i = args.indexOf(h); return i >= 0 && args.splice(i, 1); }), to = args.indexOf('--to');
    const id = cmd === 'export' ? (help && to === args.length - 1 ? undefined : flag('to')) : args.shift(), app = list.find((x) => x.id === id);
    const usage = (cmd === 'export' ? `usage: betterartifacts export <feedback.json... | folder> ${app?.takes === 'values' ? '[review.json] ' : ''}--to ${id || '<app>'} [--option b] [--all] [--out file]
  --option  one version's notes (the timed apps take one version at a time; without it, the pick)
  --all     likes and the note on the whole round too
  --out     where to save it; - prints it` : `usage: betterartifacts import ${id || '<app>'} <files...> [--out folder]`).replaceAll('betterartifacts ', `${ME} `);
    const own = (x) => { const o = Object.entries(x.options || {}), w = Math.max(8, ...o.map(([k]) => k.length + 1), x.extra ? x.extra.id.length + 1 : 0); return [...o.map(([k, v]) => `  --${k.padEnd(w)}${v.label}${v.choices ? `: ${v.choices.join(', ')}` : ''} (${v.value === '' ? 'can be left out' : `${v.value} if left out`})${v.help ? `: ${v.help}` : ''}`), ...(x.extra ? [`  --${x.extra.id.padEnd(w)}${x.extra.label}. ${x.extra.help || ''}`] : [])].join('\n'); };
    const all = list.map((x) => `  ${x.id.padEnd(14)}${x.name}: ${x.what}`).join('\n');
    if (help) return console.log(app ? `${usage}\n${own(app)}\n\n${app.name}: ${app.what}\n${(app.how || []).map((h, i) => `${i + 1}. ${typed(h)}`).join('\n')}`.replace(/\n\n\n/, '\n\n') : `${usage}\n\nOne app's own options: ${ME} ${cmd} ${cmd === 'export' ? '--to <app>' : '<app>'} --help\n${all}`);
    if (!app) fail(`${id ? `no connection "${id}"` : usage}\n${all}`);
    const out = flag('out'), option = flag('option'), options = {};
    if (cmd === 'export') { const i = args.indexOf('--all'); if (i >= 0) { args.splice(i, 1); options.all = true; } }
    for (const k of Object.keys(app.options || {})) { const v = flag(k); if (v !== undefined) options[k] = v; }
    const extras = [];
    for (let v; app.extra && (v = flag(app.extra.id)) !== undefined;) extras.push(v);
    const odd = args.find((a) => a.startsWith('--'));
    if (odd) fail(`${odd}: not known. Besides ${cmd === 'export' ? '--option, --all and --out' : '--out'}, ${app.name} takes ${[...Object.entries(app.options || {}).map(([k, o]) => `--${k} (${o.label}${o.value === '' ? '' : `, ${o.value}`})`), ...(app.extra ? [`--${app.extra.id} <file> (${app.extra.label})`] : [])].join(', ') || 'nothing'}`);
    if (!args.length) fail(usage);
    try {
      const lost = [...args, ...extras].find((f) => !existsSync(f));
      if (lost) throw new Error(`no file or folder ${lost}`);
      if (cmd === 'export') {
        const from = args.flatMap((f) => (statSync(f).isDirectory() ? readdirSync(f).filter((n) => /\.feedback\.json$/i.test(n)).sort().map((n) => join(f, n)) : [f])), docs = from
          .map((f) => { try { return JSON.parse(readFileSync(f, 'utf8')); } catch (e) { throw new Error(`${f}: ${e.message}`); } });
        if (!docs.length) throw new Error(`no feedback file in ${args.join(', ')}`);
        docs.forEach((d, i) => { docs[i] = withLast(d, from[i]); });
        const ready = app.prepare && await app.prepare({ docs: gather(app, docs, { option, all: options.all }).docs, files: extras.map((f) => ({ name: basename(f), bytes: new Uint8Array(readFileSync(f)) })), picture: pixels });
        const r = exportNotes(app, docs, { option, options, ready }), dest = out || r.file;
        if (dest === '-') { for (const s of r.say) console.error(`note: ${typed(s)}`); return process.stdout.write(r.text ?? Buffer.from(r.bytes)); }
        mkdirSync(dirname(resolve(dest)), { recursive: true });
        writeFileSync(dest, r.text ?? r.bytes);
        console.log(`${r.count} ${app.takes === 'values' ? 'value' : 'note'}${r.count === 1 ? '' : 's'} for ${app.name} in ${relative(process.cwd(), resolve(dest))}`);
        for (const s of r.say) console.log(`note: ${typed(s)}`);
        app.how.forEach((s, i) => console.log(`${i + 1}. ${typed(s)}`));
      } else {
        const files = args.map((f) => { const b = readFileSync(f); return { name: basename(f), bytes: new Uint8Array(b), text: b.toString('utf8') }; });
        const r = await app.read({ files, options: Object.fromEntries(Object.entries(app.options || {}).map(([k, o]) => [k, options[k] ?? o.value])) });
        const dest = out || '.', reply = (t) => { try { const d = JSON.parse(t); return d.replies && !d.options ? `${d.review}\n${d.round}` : ''; } catch { return ''; } };
        for (const f of r.files) {
          // a reply file that was given is the one to fill in, wherever it is
          const k = f.text && reply(f.text), same = k && !out ? args.find((a, i) => /\.json$/i.test(a) && reply(files[i].text) === k) : '', p = same || join(dest, f.name);
          if (f.fresh && existsSync(p) && !args.some((a) => resolve(a) === resolve(p))) fail(`error: ${relative(process.cwd(), resolve(p))} is already there. Give it with the other files, so its answers are kept, or name another folder with --out`);
          mkdirSync(dirname(resolve(p)), { recursive: true }); writeFileSync(p, f.text ?? f.bytes); console.log(`wrote ${relative(process.cwd(), resolve(p))}`);
        }
        for (const s of r.say || []) console.log(`note: ${typed(s)}`);
        // what to do next, once it is done; `how` starts before that
        if (r.then) for (const s of r.then) console.log(typed(s));
        else (app.how || []).forEach((s, i) => console.log(`${i + 1}. ${typed(s)}`));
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
  console.log(`Without Node: https://youtouch.github.io/BetterArtifacts/connect/ does the same in a browser. Guides: ${guide('connect/README.md')}`);
}
if (ran(import.meta.url)) await main(process.argv.slice(2));
