#!/usr/bin/env node
// Builds a review page from one JSON file, with no HTML to write: the shortest way for an agent
// in a game engine project to put proposals in front of a developer.
// Usage: node tools/review.mjs review.json out/dir
// review.json is the page config (see docs/format.md) with two extra fields:
//   "search": one or two sentences that say what the page shows (for the claude:search tag)
//   "css":    optional styles, if a panel's "html" needs them
// Files it names (captures, clips) are copied next to the page, keeping their relative paths.
// Then publish out/dir with the claude-artifacts publish_files tool.
import { readFileSync, writeFileSync, mkdirSync, copyFileSync, existsSync, statSync, renameSync } from 'node:fs';
import { dirname, join, resolve, normalize, relative } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { check } from './check.mjs';

const root = dirname(fileURLToPath(import.meta.url));
const escHtml = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

// kit: 'inline' puts the kit in the page (for publishing), or a path for a page that loads it.
export function specToHtml(spec, kit = 'inline') {
  const { search = '', css = '', ...cfg } = spec;
  const json = JSON.stringify(cfg, null, 1).replace(/<\//g, '<\\/');
  const kitTag = kit === 'inline'
    ? `<script>\n${readFileSync(join(root, '../kit/review-kit.js'), 'utf8').replace(/<\/script/gi, '<\\/script')}\n</script>`
    : `<script src="${escHtml(kit)}"></script>`;
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escHtml(cfg.title || cfg.review || 'Review')}</title>
<meta name="claude:search" content="${escHtml(search || cfg.question || cfg.title || '')}">
${css ? `<style>\n${css}\n</style>\n` : ''}</head>
<body>
<script type="application/json" id="rk-config">
${json}
</script>
${kitTag}
</body>
</html>
`;
}

// Relative file paths named anywhere in the config: token values, panel images and videos, option media.
export function filesOf(spec, base) {
  const out = new Set();
  const walk = (v) => {
    if (typeof v === 'string') {
      const m = v.match(/^(?:image\s+)?=?([\w./-]+\.(?:png|jpe?g|gif|webp|svg|mp4|webm|mp3|ogg|wav|m4a))$/i);
      if (m && !m[1].startsWith('/') && !m[1].includes('..')) {
        const f = normalize(join(base, m[1]));
        if (existsSync(f) && statSync(f).isFile()) out.add(m[1]);
      }
    } else if (v && typeof v === 'object') for (const x of Object.values(v)) walk(x);
  };
  walk(spec);
  return [...out];
}

// One line per token, panel and option: short to write back, easy to edit.
export function compactJson(spec) {
  const one = (v) => JSON.stringify(v).replace(/,"/g, ', "').replace(/":/g, '": ');
  const lines = Object.entries(spec).map(([k, v]) => {
    if (k === 'tokens' || k === 'data') return `  "${k}": {\n${Object.entries(v).map(([t, d]) => `    ${JSON.stringify(t)}: ${one(d)}`).join(',\n')}\n  }`;
    if (Array.isArray(v) && v.length && typeof v[0] === 'object') return `  "${k}": [\n${v.map((x) => '    ' + one(x)).join(',\n')}\n  ]`;
    return `  "${k}": ${one(v)}`;
  });
  return `{\n${lines.join(',\n')}\n}\n`;
}

// A first review.json from the bridge's export: the tokens, panels that fit them, Today and three empty proposals.
// tokens: the export answer ({"tokens": {...}}) or the tokens themselves. captures: option ids with a picture.
export function starter(id, tokens = {}, captures = []) {
  tokens = { ...(tokens.tokens || tokens) };
  const kind = (v) => String(v).trim().split(/\s+/)[0];
  const blocks = (k) => Object.keys(tokens).filter((t) => kind(tokens[t]) === k);
  const panels = [];
  if (captures.length) {
    tokens.shot = `image =captures/${captures.includes('today') ? 'today' : captures[0]}.png`;
    panels.push({ image: '{shot}', title: 'Game view', span: 2, rows: 2, part: 'capture' });
  }
  if (blocks('particles').length) panels.push({ particles: blocks('particles'), origin: '0.5,0.85', bg: '#000', span: captures.length ? 1 : 2, rows: 2 });
  for (const m of blocks('motion')) panels.push({ motion: m, items: ['One', 'Two', 'Three'] }, { curve: m });
  if (blocks('sfx').length) panels.push({ sfx: blocks('sfx') });
  for (const m of blocks('music')) panels.push({ music: m, span: 2 });
  const colors = Object.keys(tokens).filter((t) => kind(tokens[t]) === 'color');
  if (colors.length) panels.push({ swatches: colors.slice(0, 8), title: 'Colors' });
  const plain = Object.keys(tokens).filter((t) => t !== 'shot' && !['particles', 'motion', 'sfx', 'music', 'color', 'image'].includes(kind(tokens[t])));
  if (plain.length) panels.push({ text: plain.slice(0, 6).map((t) => `${t} {${t}}`).join(' · '), title: 'Values', size: 13 });
  const opt = (o, label) => ({ id: o, label, summary: '', tokens: captures.includes(o) && o !== 'today' ? { shot: `captures/${o}.png` } : {} });
  return {
    review: id, round: 1, title: '', question: '', search: '', view: 'grid', columns: 3,
    ...(blocks('particles').length + blocks('motion').length + blocks('music').length ? { loop: blocks('music').length ? 'auto' : 4 } : {}),
    tokens, panels,
    options: [{ id: 'today', label: 'Today', summary: '' }, opt('a', 'A'), opt('b', 'B'), opt('c', 'C')],
  };
}

// The engine's capture command for a review.json: each option's values, by the ~path they live at, so the values
// are written once (in review.json) and the pictures always match the page. Simple tokens only: blocks
// (particles, motion, sfx, music) are drawn live by the page.
const BLOCKS = ['particles', 'motion', 'sfx', 'music', 'curve', 'image', 'video'];
const tokenParts = (v) => {
  const s = String(v).trim();
  const def = s.match(/(?:^|\s)=(\S+)/), where = s.match(/(?:^|\s)~(\S+)/);
  return { kind: s.split(/\s+/)[0], def: def ? def[1] : undefined, where: where ? where[1] : undefined, text: /^text\b/.test(s) };
};
const valueText = (v) => String(v);

export function optionValues(spec) {
  const opts = spec.options || [], byId = Object.fromEntries(opts.map((o) => [o.id, o]));
  const first = opts[0]?.id;
  const own = (o, seen = new Set()) => {
    if (!o || seen.has(o.id)) return {};
    seen.add(o.id);
    const base = o.extends ? own(byId[o.extends], seen) : o.id === first ? {} : own(byId[first], seen);
    return { ...base, ...(o.tokens || {}) };
  };
  const out = {};
  for (const o of opts) {
    const vals = {}, set = own(o);
    for (const [name, v] of Object.entries(spec.tokens || {})) {
      const t = tokenParts(v);
      if (!t.where || BLOCKS.includes(t.kind) || !(name in set)) continue;
      const now = valueText(set[name]), was = t.def === undefined ? undefined : t.text ? t.def.replace(/_/g, ' ') : t.def;
      if (now !== was) vals[t.where] = now;
    }
    out[o.id] = vals;
  }
  return out;
}

// Writes the capture command and, if the page has no game view yet, adds one that shows captures/<option>.png.
export function captureCommand(spec, outRel, camera) {
  const cmd = { cmd: 'capture', ...(camera ? { camera } : {}), out: outRel,
    width: spec.stage?.width || 1280, height: spec.stage?.height || 720, options: optionValues(spec) };
  const next = JSON.parse(JSON.stringify(spec));
  const wired = Object.values(next.tokens || {}).some((v) => /captures\//.test(String(v)));
  if (!wired) {
    next.tokens = { shot: `image =captures/${next.options?.[0]?.id || 'today'}.png`, ...(next.tokens || {}) };
    next.panels = [{ image: '{shot}', title: 'Game view', span: 2, rows: 2, part: 'capture' }, ...(next.panels || [])];
    next.options = (next.options || []).map((o, i) => (i === 0 ? o : { ...o, tokens: { shot: `captures/${o.id}.png`, ...(o.tokens || {}) } }));
  }
  return { cmd, spec: wired ? null : next };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href && process.argv[2] === 'capture') {
  // node tools/review.mjs capture ReviewKit/inventory/review.json ReviewKit/inbox/capture.json ["Main Camera"]
  const [src, cmdFile, camera] = process.argv.slice(3);
  if (!src || !cmdFile) { console.error('usage: node tools/review.mjs capture <review.json> <inbox/command.json> [camera]'); process.exit(2); }
  let spec;
  try { spec = JSON.parse(readFileSync(src, 'utf8')); } catch (e) { console.error('error: ' + src + ' is not valid JSON: ' + e.message); process.exit(1); }
  const outRel = relative(process.cwd(), join(dirname(resolve(src)), 'captures')).split('\\').join('/');
  const { cmd, spec: wiredSpec } = captureCommand(spec, outRel, camera);
  const empty = Object.entries(cmd.options).filter(([id, v]) => id !== spec.options?.[0]?.id && !Object.keys(v).length).map(([id]) => id);
  mkdirSync(dirname(resolve(cmdFile)), { recursive: true });
  writeFileSync(cmdFile + '.tmp', JSON.stringify(cmd, null, 1));
  renameSync(cmdFile + '.tmp', cmdFile); // the editor never reads half a command
  if (wiredSpec) writeFileSync(src, compactJson(wiredSpec));
  console.log(`wrote ${cmdFile}: ${Object.keys(cmd.options).length} options -> ${outRel}/<option>.png` +
    (wiredSpec ? `; added a "Game view" panel and the shot token to ${src}` : '') +
    (empty.length ? `\nwarn: option ${empty.join(', ')} changes no value that has a ~path, so its picture will look like Today` : ''));
} else if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href && process.argv[2] === 'new') {
  // node tools/review.mjs new ReviewKit/inventory [export-answer.json]
  const [dir, from] = process.argv.slice(3);
  if (!dir) { console.error('usage: node tools/review.mjs new <folder> [export-answer.json]'); process.exit(2); }
  const file = join(dir, 'review.json');
  if (existsSync(file)) { console.error(`error: ${file} exists; edit it instead`); process.exit(1); }
  let tokens = {};
  if (from) try { tokens = JSON.parse(readFileSync(from, 'utf8')); } catch (e) { console.error('error: ' + from + ': ' + e.message); process.exit(1); }
  const capDir = join(dir, 'captures');
  const captures = existsSync(capDir) ? ['today', 'a', 'b', 'c'].filter((o) => existsSync(join(capDir, o + '.png'))) : [];
  const id = (dir.split(/[\\/]/).filter(Boolean).pop() || 'review').toLowerCase().replace(/[^\w-]+/g, '-');
  mkdirSync(dir, { recursive: true });
  writeFileSync(file, compactJson(starter(id, tokens, captures)));
  console.log(`wrote ${file}: ${Object.keys(starter(id, tokens, captures).tokens).length} tokens, ${captures.length} captures. Fill title, question, search, each summary and the values a, b and c change; then build.`);
} else if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [src, outDir] = process.argv.slice(2);
  if (!src || !outDir) { console.error('usage: node tools/review.mjs review.json out/dir   |   new <folder> [export-answer.json]   |   capture <review.json> <inbox/command.json> [camera]'); process.exit(2); }
  let spec;
  try { spec = JSON.parse(readFileSync(src, 'utf8')); } catch (e) { console.error('error: ' + src + ' is not valid JSON: ' + e.message); process.exit(1); }
  const html = specToHtml(spec);
  const { errors, warns, info } = check(specToHtml(spec, 'review-kit.js'));
  for (const w of warns) console.log('warn: ' + w);
  if (errors.length) { for (const e of errors) console.log('error: ' + e); process.exit(1); }
  mkdirSync(outDir, { recursive: true });
  const base = dirname(resolve(src)), files = filesOf(spec, base);
  for (const f of files) { mkdirSync(dirname(join(outDir, f)), { recursive: true }); copyFileSync(join(base, f), join(outDir, f)); }
  writeFileSync(join(outDir, 'index.html'), html);
  console.log(`built ${relative(process.cwd(), join(outDir, 'index.html'))} (${Math.round(html.length / 1024)} KB, config ${Math.round(JSON.stringify(spec).length / 102.4) / 10} KB)${files.length ? ' + ' + files.join(', ') : ''} | review ${info.review} r${info.round} | parts ${info.parts.join(',')}`);
}
