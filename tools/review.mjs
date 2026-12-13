#!/usr/bin/env node
// Builds a review page from one JSON file, with no HTML to write: the shortest way for an agent
// in a game engine project to put proposals in front of a developer.
// Usage: node tools/review.mjs review.json out/dir
// review.json is the page config (see docs/format.md) with two extra fields:
//   "search": one or two sentences that say what the page shows (for the claude:search tag)
//   "css":    optional styles, if a panel's "html" needs them
// Files it names (captures, clips) are copied next to the page, keeping their relative paths.
// Then open out/dir/index.html, or publish the folder: docs/PIPELINES.md.
import { readFileSync, writeFileSync, mkdirSync, copyFileSync, existsSync, statSync } from 'node:fs';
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

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [src, outDir] = process.argv.slice(2);
  if (!src || !outDir) { console.error('usage: node tools/review.mjs review.json out/dir'); process.exit(2); }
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
