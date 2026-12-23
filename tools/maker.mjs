#!/usr/bin/env node
// Builds the page maker (maker/) into one HTML file: its own script and styles, the kit it puts in every page, and a few
// sample files. It works opened from disk or on any host, and sends nothing anywhere.
//   node tools/maker.mjs [out.html]          (out defaults to maker.html)
import { brandPage } from './brand.mjs';
import { readWords } from './words.mjs';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, extname, join, relative, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { generator, generatorTag } from './version.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (f) => readFileSync(join(root, f), 'utf8');
const MIME = { '.png': 'image/png', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.mp4': 'video/mp4', '.wav': 'audio/wav', '.obj': 'text/plain', '.html': 'text/html' };

/* A small bundler for this project's own modules: each file runs once in a function of its own and hands out what it
 * exports. It knows "import { a, b as c } from './x.js'" and "export const/function/{ … }", which is all they use. */
export function bundle(entry) {
  const order = [], done = new Map();
  const visit = (file) => {
    if (done.has(file)) return done.get(file);
    const id = `m${done.size}`;
    done.set(file, id);
    const names = new Set();
    const src = readFileSync(join(root, file), 'utf8').replace(/^#!.*\n/, '')
      .replace(/^import\s*\{([^}]*)\}\s*from\s*'([^']+)';?$/gm, (all, what, from) => {
        if (!from.startsWith('.')) throw new Error(`${file} imports ${from}: the page maker runs in a browser`);
        return `const {${what.replace(/\s+as\s+/g, ': ')}} = ${visit(relative(root, resolve(root, dirname(file), from)).split('\\').join('/'))};`;
      })
      .replace(/^export default /m, 'const byDefault = ') // a connection's own entry, which the maker doesn't use
      .replace(/^export\s*\{([^}]*)\};?$/gm, (all, what) => { what.split(',').map((x) => x.trim()).filter(Boolean).forEach((x) => names.add(x)); return ''; })
      .replace(/^export\s+((?:async\s+)?function\s+|const\s+|let\s+|class\s+)([\w$]+)/gm, (all, kind, name) => { names.add(name); return kind + name; });
    if (/^\s*(import|export)\b/m.test(src.replace(/`[\s\S]*?`/g, ''))) throw new Error(`${file}: an import or export the bundler does not know`);
    order.push(`const ${id} = (() => { // ${file}\n${src}\nreturn { ${[...names].join(', ')} };\n})();`);
    return id;
  };
  visit(entry);
  return `(() => {\n'use strict';\n${order.join('\n')}\n})();`;
}
const safe = (s) => s.replace(/<\/script/gi, '<\\/script').replace(/<!--/g, '<\\!--');

export async function makerHtml() {
  const { STARTS } = await import(pathToFileURL(join(root, 'maker/starts.js'))), { ICONS } = await import(pathToFileURL(join(root, 'maker/icons.js')));
  const samples = {};
  for (const s of STARTS) for (const [f] of s.sample.files || []) samples[f] ||= `data:${MIME[extname(f)]};base64,${readFileSync(join(root, f.startsWith('maker/') ? f : `examples/${f}`)).toString('base64')}`;
  const json = (id, v) => `<script type="application/json" id="${id}">${JSON.stringify(v).replace(/</g, '\\u003c')}</script>`;
  const data = `<script type="text/plain" id="bm-kit">\n${read('kit/review-kit.js').replace(/<\/script/gi, '<\\/script')}\n</script>\n${json('bm-samples', samples)}\n${json('bm-icons', ICONS)}\n${json('bm-words', readWords(read('kit/words.txt')))}`;
  return generatorTag(brandPage(read('maker/index.html')).replace('/*CSS*/', () => `\n${read('maker/maker.css').trim()}\n`).replace('<!--DATA-->', () => data).replace('/*JS*/', () => `\n${safe(bundle('maker/maker.js'))}\n`));
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const out = process.argv[2] || 'maker.html', html = await makerHtml();
  mkdirSync(dirname(resolve(out)), { recursive: true });
  writeFileSync(out, html);
  console.log(`built ${out} (${Math.round(html.length / 1024)} KB, one file; ${generator()})`);
}
