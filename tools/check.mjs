#!/usr/bin/env node
// Checks a review page before publishing. Prints one line per problem, then a short summary.
// Usage: node tools/check.mjs path/to/index.html
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { ran } from './say.mjs';

// The kit's own short-token and expression code, so the check and the page read a config the same way.
const kitSrc = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', 'kit', 'review-kit.js'), 'utf8');
const region = kitSrc.slice(kitSrc.indexOf('/*<normalize>*/'), kitSrc.indexOf('/*</normalize>*/'));
const { normalizeTokens, evalExpr, fillText, seqBeats, mapInfo, dlgScript, BLOCK_TOKENS, panelsHtml, setOf, SET_ASKS, checklistOf, printOf, printFit, printSize } = new Function(region + '\nreturn { normalizeTokens, evalExpr, fillText, seqBeats, mapInfo, dlgScript, BLOCK_TOKENS, panelsHtml, setOf, SET_ASKS, checklistOf, printOf, printFit, printSize };')();
const isGlb = (s) => typeof s === 'string' && s.startsWith('data:model/gltf-binary;base64,');
// the names of the animations in a packed glTF model
const glbClips = (s) => { try { const b = Buffer.from(s.slice(s.indexOf(',') + 1), 'base64'); return (JSON.parse(b.subarray(20, 20 + b.readUInt32LE(12)).toString('utf8')).animations || []).map((a, i) => a.name || `clip ${i + 1}`); } catch { return []; } };
const BLOCKS = [...Object.keys(BLOCK_TOKENS), 'curve', 'table', 'sequence', 'map', 'controls', 'page'];

export function check(html) {
  const errors = [], warns = [];
  const m = html.match(/<script[^>]*id=["']rk-config["'][^>]*>([\s\S]*?)<\/script>/i);
  if (!m && /id=["']ba-lock["']/.test(html)) return { errors: ['this page is locked (tools/lock.mjs): check the page before you lock it'], warns, info: {} };
  if (!m && /id=["']ba-pages["']/.test(html)) return { errors: ['this is a review session (tools/session.mjs): check each page that goes in it'], warns, info: {} };
  if (!m) return { errors: ['no <script type="application/json" id="rk-config"> found'], warns, info: {} };
  let cfg;
  try { cfg = JSON.parse(m[1]); } catch (e) { return { errors: ['rk-config is not valid JSON: ' + e.message], warns, info: {} }; }
  if (!/<title>[^<]+<\/title>/i.test(html)) errors.push('missing <title>');
  // A built page carries the kit inline: its source is full of markup in quotes, which is the kit's, not the page's.
  const kitInline = /BetterArtifacts review kit/.test(html);
  html = html.replace(/<script(?![^>]*\bsrc=)(?![^>]*application\/json)[^>]*>(?:(?!<\/script>)[\s\S])*?window\.ReviewKit\s*=[\s\S]*?<\/script>/gi, '<script></script>');
  // a page made of panels: check the template the kit will build from them
  if (cfg.panels != null) {
    if (!Array.isArray(cfg.panels) || !cfg.panels.length) errors.push('panels must be a list of panel objects');
    else if (!/data-template=["']panels["']/.test(html)) html = html.replace(/<\/body>|$/i, (m) => `<template data-template="panels">${panelsHtml(cfg)}</template>${m}`);
  }
  if (!/<meta\s+name=["']claude:search["']/i.test(html)) warns.push('missing <meta name="claude:search"> after the title');
  if (!/review-kit(\.min)?\.js/.test(html) && !kitInline) errors.push('the page does not load review-kit.js');

  // templates and their parts
  const templates = {};
  for (const t of html.matchAll(/<template\s+[^>]*data-(?:template|option)=["']([^"']+)["'][^>]*>([\s\S]*?)<\/template>/gi)) {
    templates[t[1]] = [...t[2].matchAll(/data-part=["']([^"']+)["']/g)].map((x) => x[1]);
  }
  for (const [id, parts] of Object.entries(templates)) {
    const dup = parts.filter((p, i) => parts.indexOf(p) !== i);
    if (dup.length) errors.push(`${id === 'panels' ? 'the panels use' : `template "${id}" repeats`} data-part ${[...new Set(dup)].join(', ')}${id === 'panels' ? ' more than once' : ''}: each name is one place to point at${id === 'panels' ? ' (a panel\'s own "part" counts too, so give it another name than what is in it)' : ''}`);
  }
  if (cfg.fps != null && !(typeof cfg.fps === 'number' && cfg.fps > 0 && cfg.fps <= 240)) errors.push('fps: the frames a second the pictures were made at, a number up to 240, like 60');
  if (cfg.screens != null && cfg.screens !== 'views') errors.push('screens: only "views" (points of view on the same moment); the screens themselves are the data-screen parts of the template');
  if (cfg.widths != null) {
    const list = Array.isArray(cfg.widths) ? cfg.widths.map((x) => (x && typeof x === 'object' ? x.width : x)) : null;
    if (!list || !list.length) errors.push('widths: give a list, like [390, 768, 1280]');
    else for (const w of list) if (!(Number.isInteger(w) && w >= 200 && w <= 4000)) errors.push(`widths: ${JSON.stringify(w)} is not a width in pixels from 200 to 4000`);
    if (cfg.set != null) warns.push('widths: a set of pictures has no widths; give each picture its own item');
    else if (Array.isArray(cfg.panels) && !cfg.panels.some((p) => 'html' in (p || {}) || 'page' in (p || {}))) warns.push('widths: nothing here is laid out again, since no panel is html or page; pictures taken at several widths go in a set');
    const css = [...html.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/gi)].map((x) => x[1]).join('\n');
    if (/@media[^{]*\b(?:height|orientation|aspect-ratio)\b/i.test(css)) warns.push('widths: @media on height or orientation still looks at the browser window, not at the page');
  }
  if (cfg.where != null) {
    const all = new Set(Object.values(templates).flat());
    if (typeof cfg.where !== 'object' || Array.isArray(cfg.where)) errors.push('where: give an object, { "part": "where it lives in the game" }');
    else for (const [p, s] of Object.entries(cfg.where)) {
      if (typeof s !== 'string' || !s.trim()) errors.push(`where.${p}: give the place as text, like a prefab path or a source file`);
      else if (all.size && !all.has(p)) warns.push(`where.${p}: no data-part="${p}" in any template${near(p, [...all])}`);
    }
  }
  let tokens, uses;
  try { ({ tokens, uses } = normalizeTokens(cfg.tokens || {})); } catch (e) { errors.push('tokens: ' + e.message); tokens = {}; uses = {}; }
  const types = ['color', 'number', 'px', 'select', 'bool', 'text', 'image'];
  for (const [k, d] of Object.entries(tokens)) {
    if (!/^[a-z][\w-]*$/i.test(k)) errors.push(`token "${k}": use letters, digits, - or _`);
    if (d.type && !types.includes(d.type)) errors.push(`token "${k}": type must be one of ${types.join(', ')}`);
    if (d.type === 'select' && !Array.isArray(d.options)) errors.push(`token "${k}": select needs options`);
    if ((d.type === 'number' || d.type === 'px') && (d.min == null || d.max == null)) warns.push(`token "${k}": give min and max so the slider fits`);
  }
  // two tokens bound to one field: an apply writes both, so the engine keeps only the later value
  const bySrc = {};
  for (const [k, d] of Object.entries(tokens)) if (d.src) (bySrc[d.src] ||= []).push(k);
  for (const [src, ks] of Object.entries(bySrc)) if (ks.length > 1) warns.push(`tokens ${ks.map((k) => `"${k}"`).join(' and ')} ${ks.length > 2 ? 'all' : 'both'} write to ~${src}: the game keeps only one value, so give each its own ~path`);
  for (const m of html.matchAll(/data-page=["']([^"']*)["']/g)) if (!m[1].trim()) errors.push('a page panel needs "page": the .html file, usually a token like "{mock}"');
  const usedVars = new Set([...html.matchAll(/var\(--([\w-]+)/g)].map((x) => x[1]));
  // tokens read by built-in blocks (data-use="spark" reads spark-*) and by expressions in data-text, data-show and data-style
  const blockUses = [...html.matchAll(/data-use=["']([^"']+)["']/g)].map((x) => x[1]);
  for (const k of Object.keys(tokens)) if (blockUses.some((u) => k.startsWith(u + '-'))) usedVars.add(k);
  // a controls block reads one token per action (data-acts="jump dash")
  for (const m of html.matchAll(/data-acts=["']([^"']+)["']/g)) for (const k of m[1].split(/[\s,]+/)) if (tokens[k]) usedVars.add(k);
  // the attribute ends at its own quote, so data-show="steps == 'two-step'" keeps its quoted text
  const exprs = [...html.matchAll(/data-(text|show|style|src|map|script|lang|scene|image|from|to|page)=(["'])(.*?)\2/g)].filter((x) => !['src', 'map', 'script', 'lang', 'scene', 'image', 'from', 'to', 'page'].includes(x[1]) || x[3].includes('{')).map((x) => x[3]);
  const tableExprs = Object.values(cfg.data || {}).flatMap((d) => [...(d.columns || []).map((c) => c.expr).filter(Boolean),
    ...(d.rows || []).flatMap((r) => Object.values(r).filter((v) => typeof v === 'string' && v.startsWith('='))),
    ...(d.beats || []).flatMap((b) => [typeof b.dur === 'string' ? b.dur : '', ...['label', 'say', 'bg', 'image'].flatMap((f) => [...String(b[f] ?? '').matchAll(/\{([^{}]+)\}/g)].map((x) => x[1]))]).filter(Boolean),
    ...(typeof d.fade === 'string' ? [d.fade] : []),
    ...Object.values(d.legend || (d === cfg.data?.legend ? d : {})).flatMap((v) => [...String(v?.color ?? '').matchAll(/\{([^{}]+)\}/g)].map((x) => x[1]))]);
  for (const k of Object.keys(tokens)) if ([...exprs, ...tableExprs].some((e) => new RegExp(`(?<![\\w-])${k.replace(/-/g, '\\-')}(?![\\w-])`).test(e))) usedVars.add(k);
  // playback speed and volume of a video or sound: data-rk-rate / data-rk-volume, or an option's media.rate / media.volume
  const mediaRefs = [...[...html.matchAll(/data-rk-(rate|volume)=(["'])(.*?)\2/g)].map((x) => [x[1], x[3]]),
    ...(cfg.options || []).flatMap((o) => ['rate', 'volume'].filter((f) => o.media?.[f]).map((f) => [f, String(o.media[f])]))];
  for (const [what, k] of mediaRefs) {
    if (k in tokens) usedVars.add(k);
    else errors.push(`${what === 'rate' ? 'playback speed' : 'volume'} names "${k}", which is not a token${near(k, Object.keys(tokens))}`);
  }
  // Mounts read tokens in script, as t['name'] or t.name: count those as used too.
  const scripts = [...html.matchAll(/<script(?![^>]*application\/json)[^>]*>([\s\S]*?)<\/script>/g)].map((x) => x[1]).join('\n');
  const inScript = (k) => scripts.includes(`'${k}'`) || scripts.includes(`"${k}"`) || new RegExp(`\\.${k}\\b`).test(scripts);
  // a token with ~src is bound to the game: it can be a value to write back even when the page does not draw it
  for (const k of Object.keys(tokens)) if (!usedVars.has(k) && tokens[k].type !== 'bool' && !tokens[k].src && !inScript(k)) warns.push(`token "${k}" is never used as var(--${k}) or read by a mount`);

  if (cfg.lang != null && cfg.lang !== 'all' && ![].concat(cfg.lang).every((l) => /^[a-z]{2}(-[A-Z]{2})?$/.test(l))) errors.push('lang must be a language like "fr", a list like ["fr", "ja"], or "all": docs/LANGUAGES.md');
  if (cfg.blind != null && typeof cfg.blind !== 'boolean') errors.push('blind must be true or false');
  if (cfg.blind && (cfg.options || []).length < 3) warns.push('blind: with fewer than 3 options the names are easy to guess');
  if (cfg.theme != null) {
    const t = cfg.theme;
    if (typeof t !== 'object' || Array.isArray(t)) errors.push('theme must be { "accent": "#rrggbb", "mode": "dark", "stage": "#rrggbb", "font": "Inter, sans-serif" }');
    else {
      for (const k of Object.keys(t)) if (!['accent', 'mode', 'stage', 'font'].includes(k)) warns.push(`theme.${k} is not used${near(k, ['accent', 'mode', 'stage', 'font'])}`);
      for (const k of ['accent', 'stage']) if (t[k] != null && !/^#[0-9a-f]{6}$/i.test(t[k])) errors.push(`theme.${k} should be #rrggbb`);
      if (t.mode != null && !['light', 'dark'].includes(t.mode)) errors.push('theme.mode should be light or dark');
      if (t.font != null && !/^[\w\s,"'-]{1,120}$/.test(t.font)) errors.push('theme.font: font names only, like "Inter, sans-serif"');
    }
  }
  if (cfg.view != null && !['single', 'side', 'wipe', 'overlay', 'grid'].includes(cfg.view)) errors.push('view must be single, side, wipe, overlay or grid');
  if (cfg.loop != null && cfg.loop !== 'auto' && !(typeof cfg.loop === 'number' && cfg.loop > 0)) errors.push('loop must be a length in seconds, like 2.4, or "auto" (the longest sequence, map walk or music loop)');
  const checkMoments = (list, where) => {
    if (list == null) return;
    if (!Array.isArray(list)) return errors.push(`${where}moments must be a list of { "t": seconds, "label": "Contact" }`);
    for (const m of list) {
      if (typeof m?.t !== 'number' || !m.label) errors.push(`${where}moment ${JSON.stringify(m)} needs a number t and a label`);
      else if (+cfg.loop && m.t > cfg.loop) warns.push(`${where}moment "${m.label}" at ${m.t}s is after the end of the ${cfg.loop}s loop`);
    }
  };
  checkMoments(cfg.moments, '');
  for (const o of cfg.options || []) checkMoments(o?.moments, `option "${o?.id}": `);

  if (cfg.checklist != null) {
    const raw = Array.isArray(cfg.checklist) ? cfg.checklist : cfg.checklist?.items, list = checklistOf(cfg), known = ['id', 'text', 'help', 'group', 'for', 'required', 'option', 'screen', 'part', 't', 'was'];
    if (!Array.isArray(raw) || !raw.length) errors.push('checklist: give a list of checks, like ["The logo is the new one"]');
    else if (list.length < raw.length) errors.push('checklist: every check needs a "text"');
    for (const x of Array.isArray(raw) ? raw : []) for (const k of Object.keys(typeof x === 'object' && x ? x : {})) if (!known.includes(k)) warns.push(`checklist: "${k}" is not used${near(k, known)}`);
    const optIds = cfg.set && !cfg.options ? setOf(cfg).options.map((o) => String(o.id)) : (cfg.options || []).map((o) => String(o?.id)), pics = cfg.set ? setOf(cfg).set.items : [], parts = [...new Set([...Object.values(templates).flat(), ...html.matchAll(/data-part=["']([^"'$]+)["']/g)].map((x) => (Array.isArray(x) ? x[1] : x)))];
    for (const c of list) {
      if (c.option && !optIds.includes(c.option)) errors.push(`checklist "${c.id}": no option "${c.option}"${near(c.option, optIds)}`);
      if (c.screen && cfg.set && !pics.some((x) => x.id === c.screen || x.file === c.screen)) errors.push(`checklist "${c.id}": no picture "${c.screen}" in the set${near(c.screen, pics.map((x) => x.file))}`);
      if (c.part && !cfg.set && parts.length && !parts.includes(c.part)) warns.push(`checklist "${c.id}": no part "${c.part}" on the page${near(c.part, parts)}`);
    }
    if (list.length > 40) warns.push(`a checklist of ${list.length} is long: people stop reading. Give each reviewer theirs with "for", or keep the ones that matter`);
  }
  const printed = [['print', cfg.print], ...(cfg.set ? setOf(cfg).set.items.filter((x) => x.print).map((x) => [`print of "${x.id}"`, x.print]) : [])].filter(([, p]) => p != null);
  for (const [name, p] of printed) {
    const known = ['width', 'height', 'unit', 'bleed', 'safe', 'fold', 'dpi'], own = name === 'print' ? printOf(cfg) : printOf(cfg, { print: p });
    if (typeof p !== 'object' || Array.isArray(p)) { errors.push(`${name}: give the size once cut, like { "width": 210, "height": 297, "unit": "mm", "bleed": 3 }`); continue; }
    for (const k of Object.keys(p)) if (!known.includes(k)) warns.push(`${name}: "${k}" is not used${near(k, known)}`);
    if (p.unit != null && !['mm', 'in'].includes(p.unit)) errors.push(`${name}.unit should be mm or in`);
    if (!own) errors.push(`${name}: "width" and "height" are the size once cut, in mm (or "unit": "in")`);
    else if (own.safe * 2 >= Math.min(own.width, own.height)) errors.push(`${name}.safe: ${own.safe} ${own.unit} leaves nothing of a ${printSize(own)} page`);
    else if (Array.isArray(p.fold) && p.fold.length !== own.fold.length) errors.push(`${name}.fold: each fold is how far it is from the left edge of the cut page, less than ${own.width} (or { "y": from the top })`);
  }
  if (cfg.set && printed.length) for (const it of setOf(cfg).set.items) for (const [src, px] of [[it.image, it.size], ...Object.entries(it.sizes).map(([k, z]) => [it.images[k], z])]) {
    const p = printOf(cfg, it), f = p && src && !/\.svg$/i.test(src) && Array.isArray(px) ? printFit(p, px) : null;
    if (f && !f.fits) warns.push(`"${it.file}": ${px.join(' × ')} px is not the shape of a ${printSize(p)} page${p.bleed ? ` with ${p.bleed} ${p.unit} bleed` : ''}, so no print marks are drawn on it`);
    else if (f && f.dpi < p.dpi * 0.97) warns.push(`"${it.file}": ${px.join(' × ')} px is ${f.dpi} dpi at ${printSize(p)}; ${p.dpi} is asked for. The page says so too: a larger export keeps that from being the note you get`);
  }
  if (cfg.print && cfg.stage?.width && !cfg.set && printOf(cfg)) {
    const p = printOf(cfg), f = printFit(p, [cfg.stage.width, cfg.stage.height]);
    if (!f.fits) errors.push(`stage: ${cfg.stage.width} × ${cfg.stage.height} is not the shape of a ${printSize(p)} page${p.bleed ? ` with ${p.bleed} ${p.unit} bleed` : ''}: leave "stage" out and it is made from "print"`);
  }
  if (cfg.text != null) {
    const files = (Array.isArray(cfg.text) ? cfg.text : Array.isArray(cfg.text?.files) ? cfg.text.files : [cfg.text]).filter(Boolean);
    if (!files.length) errors.push('text: name at least one file, like "text": "docs/spec.md"');
    if (cfg.set || cfg.panels) errors.push('a page shows a text, or panels, or a set: one of them');
    if (Array.isArray(cfg.options) && cfg.options.length > 1) warns.push('text: a text has no options to compare; for two versions of it, give the next round the new one and the page shows what changed');
    for (const f of files) if (typeof f?.body !== 'string') errors.push(`text: ${typeof f === 'string' ? f : f?.file || 'a file'}: its words are not in the page: build with review.mjs, which reads the file`);
    const size = files.reduce((n, f) => n + (f?.body?.length || 0), 0);
    if (size > 1.5e6) warns.push(`text: ${Math.round(size / 1000)} KB is more than anybody reads on one page: split it into reviews`);
    cfg.options = [{ id: 'text', label: 'The text', summary: 'The text' }];
  }
  if (cfg.set != null) {
    const said = Array.isArray(cfg.set) ? { items: cfg.set } : cfg.set || {}, { set, options } = setOf(cfg);
    if (!set.items.length) errors.push('set: give "items": a list of pictures, or a "folder" of them');
    if (said.ask != null && !SET_ASKS.includes(said.ask)) errors.push(`set.ask should be ${SET_ASKS.join(', ')}`);
    if (said.limit != null && !(Number.isInteger(said.limit) && said.limit > 0)) errors.push('set.limit should be a whole number, how many they can keep');
    if (said.limit > set.items.length) warns.push(`set.limit is ${said.limit}, more than the ${set.items.length} pictures`);
    if (cfg.panels) errors.push('a page shows a set or panels, not both');
    const none = set.items.filter((x) => !x.image && !options.some((o) => x.images[o.id]));
    if (none.length) errors.push(`set: no picture for ${none.slice(0, 5).map((x) => `"${x.id}"`).join(', ')}`);
    const odd = [...new Set(set.items.flatMap((x) => Object.keys(x.images)))].filter((k) => !options.some((o) => String(o.id) === k));
    if (odd.length) errors.push(`set: pictures for ${odd.map((k) => `"${k}"`).join(', ')}, which is not an option${near(odd[0], options.map((o) => String(o.id)))}`);
    if (set.items.length > 400) warns.push(`a set of ${set.items.length} is a lot to go through on one page: 400 or fewer opens faster`);
    cfg.options = options;
  }
  const opts = cfg.options || [];
  if (/[^\w-]/.test(cfg.review || '')) warns.push(`review "${cfg.review}": use only a-z, 0-9 and - in it: feedback files, drafts and "wait" go by this name`);
  if (opts.length < 2 && !cfg.set && !cfg.text) errors.push('give at least two options (today plus proposals)');
  for (const f of ['title', 'question']) if (!String(cfg[f] ?? '').trim()) warns.push(`config "${f}" is empty: ${f === 'question' ? 'one sentence the developer answers' : 'a few words'}`);
  for (const o of opts) if (o.id && !cfg.set && !String(o.summary ?? '').trim()) warns.push(`option "${o.id}" has no summary: one line, the idea and why`);
  const ids = new Set();
  for (const o of opts) {
    if (!o.id) { errors.push('an option has no id'); continue; }
    if (ids.has(o.id)) errors.push(`option id "${o.id}" is used twice`);
    ids.add(o.id);
    const tpl = o.template || (templates[o.id] ? o.id : cfg.template || Object.keys(templates)[0]);
    if (!o.media && !cfg.set && !cfg.text && !templates[tpl]) errors.push(`option "${o.id}": no <template data-template="${tpl ?? o.id}">`);
    if (o !== opts[0] && !cfg.set && !o.media && !o.extends && !o.template && !templates[o.id] && !Object.keys(o.tokens || {}).length) warns.push(`option "${o.id}" is the same as ${opts[0].id}: give it the values that change`);
    if (o.media && !['image', 'video', 'audio'].includes(o.media.type)) errors.push(`option "${o.id}": media.type must be image, video or audio`);
    for (const [k, v] of Object.entries(o.tokens || {})) {
      const d = tokens[k];
      if (!d) { errors.push(`option "${o.id}": unknown token "${k}"${near(k, Object.keys(tokens))}`); continue; }
      const t = d.type || (/^#/.test(String(d.default)) ? 'color' : typeof d.default === 'number' ? 'number' : 'text');
      if (t === 'color' && !/^#([0-9a-f]{6}|[0-9a-f]{8})$/i.test(v)) errors.push(`option "${o.id}": ${k} should be #rrggbb or #rrggbbaa, got ${v}`);
      if ((t === 'number' || t === 'px') && typeof v !== 'number') errors.push(`option "${o.id}": ${k} should be a number`);
      if ((t === 'number' || t === 'px') && typeof v === 'number' && ((d.min != null && v < d.min) || (d.max != null && v > d.max))) warns.push(`option "${o.id}": ${k}=${v} is outside ${d.min}..${d.max}`);
      if (t === 'select' && !(d.options || []).some((x) => (typeof x === 'object' ? x.value : x) === v)) errors.push(`option "${o.id}": ${k} "${v}" is not one of its options`);
    }
    if (o === opts[0]) for (const [k, d] of Object.entries(tokens)) if (!(k in (o.tokens || {})) && d.default === undefined && !(d.type === 'text' && /-clip$/.test(k))) warns.push(`option "${o.id}": no value for ${k} and no default`);
    if (o.was != null) {
      if (typeof o.was !== 'object' || Array.isArray(o.was)) errors.push(`option "${o.id}": was must be { token: last round's value }`);
      else for (const [k, v] of Object.entries(o.was)) {
        if (!tokens[k]) errors.push(`option "${o.id}": was names unknown token "${k}"${near(k, Object.keys(tokens))}`);
        else if (String(v).toLowerCase() === String((o.tokens || {})[k]).toLowerCase()) warns.push(`option "${o.id}": was.${k} is the same as its value now: leave it out`);
      }
    }
    if (o.changes != null && !(Array.isArray(o.changes) && o.changes.every((c) => typeof c === 'string'))) errors.push(`option "${o.id}": changes must be a list of short sentences`);
    if (o.was && (cfg.round || 1) < 2) warns.push(`option "${o.id}": was is only shown from round 2`);
  }
  if (cfg.changes != null && !(Array.isArray(cfg.changes) && cfg.changes.every((c) => typeof c === 'string'))) errors.push('changes must be a list of short sentences');
  if ((cfg.round || 1) >= 2 && !cfg.text && !cfg.changes && !opts.some((o) => o.was || o.changes || o.new)) warns.push(`round ${cfg.round}: say what changed (top-level changes, and was/changes/new on options) so the developer sees it`);
  if (opts.length > 6) warns.push('more than 6 options is hard to compare: keep today plus 3');

  if (opts.length) {
    const first = opts[0].tokens || {};
    for (const o of opts.slice(1)) {
      if (o.extends != null && !opts.some((x) => x.id === o.extends)) errors.push(`option "${o.id}": extends "${o.extends}", which is not an option`);
      const same = Object.entries(o.tokens || {}).filter(([k, v]) => o.extends == null && k in first && String(first[k]) === String(v)).map(([k]) => k);
      if (same.length > 3) warns.push(`option "${o.id}": ${same.length} tokens repeat the first option's values; options inherit them, so list only what differs`);
    }
  }
  // built-in blocks, screens, expressions
  const env = { ...Object.fromEntries(Object.entries(tokens).map(([k, d]) => [k, d.default])), ...(opts[0]?.tokens || {}) };
  for (const b of html.matchAll(/<[^>]*data-block=["']([^"']+)["'][^>]*>/g)) {
    const [tag, name] = b;
    if (!BLOCKS.includes(name)) { errors.push(`data-block="${name}": built-in blocks are ${BLOCKS.join(', ')}`); continue; }
    const use = (tag.match(/data-use=["']([^"']+)["']/) || [])[1];
    if (name === 'sequence') {
      const q = (tag.match(/data-seq=["']([^"']+)["']/) || [])[1], spec = cfg.data?.[q];
      if (!spec || !Array.isArray(spec.beats)) { errors.push(`data-block="sequence" needs data-seq naming an entry in config "data" with "beats"${q ? ` (no "${q}")` : ''}`); continue; }
      for (const o of opts.length ? opts : [{ id: 'page', tokens: {} }]) {
        const oe = { ...env, ...(o.tokens || {}) };
        spec.beats.forEach((b, i) => { const d = typeof b.dur === 'number' ? b.dur : evalExpr(String(b.dur ?? 1), oe); if (!Number.isFinite(+d) || +d < 0) errors.push(`sequence "${q}", beat ${i + 1}: dur "${b.dur}" is not a number of seconds for option "${o.id}"`); });
      }
      if (cfg.loop !== 'auto' && !(+cfg.loop >= seqBeats(spec, env).total)) warns.push(`sequence "${q}" lasts ${seqBeats(spec, env).total.toFixed(1)} s: set "loop": "auto" so the loop fits the longest option`);
      continue;
    }
    if (name === 'map') {
      const m = (tag.match(/data-map=["']([^"']+)["']/) || [])[1] || '';
      for (const o of opts.length ? opts : [{ id: 'page', tokens: {} }]) {
        const k = fillText(m, { ...env, ...(o.tokens || {}) }), entry = cfg.data?.maps?.[k] ?? cfg.data?.[k];
        if (!entry) { errors.push(`data-map="${m}" gives "${k}" for option "${o.id}": add it to config "data" (or "data.maps")`); continue; }
        const info = mapInfo(Array.isArray(entry) ? entry : entry.rows, { ...(cfg.data?.legend || {}), ...(entry.legend || {}) });
        if (info.start && info.goal && !info.route) warns.push(`map "${k}": no route from S to E`);
      }
      continue;
    }
    if (name === 'dialogue' && use && uses[use] === 'dialogue') {
      const q = (tag.match(/data-script=["']([^"']+)["']/) || [])[1] || use, lq = (tag.match(/data-lang=["']([^"']+)["']/) || [])[1] || '';
      for (const o of opts.length ? opts : [{ id: 'page', tokens: {} }]) {
        const oe = { ...env, ...(o.tokens || {}) }, k = fillText(q, oe), spec = cfg.data?.dialogues?.[k] ?? cfg.data?.[k];
        if (!spec || !Array.isArray(spec.lines) || !spec.lines.length) { errors.push(`data-block="dialogue" needs data-script naming an entry in config "data" with "lines" (option "${o.id}" gives "${k}")`); break; }
        const B = (x) => oe[`${use}-${x}`], size = +B('size') || 24, pad = +B('pad') || 0, portrait = B('portrait') || 'none';
        const box = { lang: fillText(lq, oe), cps: +B('cps'), hold: +B('hold'), lines: +B('lines') || 3, page: B('page') !== false, size, textWidth: Math.max(40, (+B('width') || 720) - 2 * pad - (portrait === 'none' ? 0 : size * 3 + pad)) };
        const sc = dlgScript(spec, oe, box);
        if (o === opts[0] || !opts.length) {
          spec.lines.forEach((l, i) => {
            if (spec.speakers && l.who != null && !spec.speakers[l.who]) warns.push(`dialogue "${k}", line ${i + 1}: speaker "${l.who}" is not in "speakers"`);
            const miss = sc.langs.filter((x) => !(l.say && typeof l.say === 'object' && x in l.say));
            if (l.say && typeof l.say === 'object' && miss.length) warns.push(`dialogue "${k}", line ${i + 1}: no ${miss.join(', ')} text`);
          });
          if (cfg.loop !== 'auto' && !(+cfg.loop >= sc.total)) warns.push(`dialogue "${k}" lasts about ${sc.total.toFixed(1)} s: set "loop": "auto" so the loop fits the longest option`);
        }
        const cut = box.page || (opts.length > 1 && o === opts[0]) ? [] : sc.langs.map((x) => [x, sc.lines.filter((l) => l.over.includes(x)).length]).filter(([, n]) => n);
        if (cut.length) warns.push(`dialogue "${k}", option "${o.id}": the ${sc.fit}-line box cuts about ${cut.map(([x, n]) => `${n} ${x}`).join(', ')} line${cut.length > 1 || cut[0][1] > 1 ? 's' : ''} (an estimate; the page measures the real font)`);
      }
      continue;
    }
    if (name === 'sprite' && use && uses[use] === 'sprite') {
      const count = +((tag.match(/data-count=["']([^"']+)["']/) || [])[1] || 0);
      for (const o of opts.length ? opts : [{ id: 'page', tokens: {} }]) {
        const oe = { ...env, ...(o.tokens || {}) }, sheet = oe[`${use}-sheet`], order = String(oe[`${use}-order`] ?? '').split(/[\s,_]+/).filter(Boolean);
        if (!sheet) { errors.push(`data-block="sprite": option "${o.id}" has no ${use}-sheet (the sprite sheet picture)`); break; }
        if (/#/.test(sheet) && !cfg.data?.frames?.[sheet]) { errors.push(`option "${o.id}": ${use}-sheet "${sheet}": build the page with review.mjs, which lists the numbered pictures`); break; }
        const bad = order.filter((x) => !/^\d+$/.test(x) || (count && +x >= count));
        if (bad.length) warns.push(`option "${o.id}": ${use}-order has ${bad.map((x) => `"${x}"`).join(', ')}, not ${count ? `a frame from 0 to ${count - 1}` : 'a frame number'}`);
      }
    }
    if (name === 'lut' && use && uses[use] === 'lut') {
      const list = Object.keys(cfg.data?.luts || {});
      if (!list.length) errors.push('data-block="lut" needs config "data.luts": { "warm": "luts/warm.cube" } (a .cube file, or the engine\'s strip as .png)');
      if (!/data-image=["'][^"']+["']/.test(tag)) errors.push(`the lut panel "${use}" needs "image": the still the tables are tried on`);
      for (const o of opts) { const m = (o.tokens || {})[`${use}-lut`]; if (m != null && m !== 'none' && !list.includes(m)) errors.push(`option "${o.id}": ${use}-lut "${m}" is not in data.luts${near(String(m), list)}`); }
    }
    if (name === 'sound' && use && uses[use] === 'sound') {
      const list = cfg.data?.sounds || {};
      if (!Object.keys(list).length) errors.push('data-block="sound" needs config "data.sounds": { "name": "sounds/file.wav" } (review.mjs reads the files named there)');
      for (const [k, s] of Object.entries(list)) if (typeof s !== 'string' || !/^data:audio\//.test(s)) errors.push(`data.sounds.${k}: not a sound in the page (build with review.mjs, which reads the file)`);
      for (const o of opts) { const m = (o.tokens || {})[`${use}-sound`]; if (m != null && !(m in list)) errors.push(`option "${o.id}": ${use}-sound "${m}" is not in data.sounds${near(String(m), Object.keys(list))}`); }
    }
    if (name === 'model' && use && uses[use] === 'model') {
      const models = cfg.data?.models || {};
      if (!Object.keys(models).length) errors.push('data-block="model" needs config "data.models": { "name": "OBJ text" } (review.mjs reads the .obj files named there)');
      for (const [k, s] of Object.entries(models)) if (!isGlb(s) && (typeof s !== 'string' || !/^v\s/m.test(s) || !/^f\s/m.test(s))) errors.push(`data.models.${k}: not OBJ text with v and f lines${typeof s === 'string' && /\.(obj|glb|gltf)$/i.test(s) ? ' (build with review.mjs, which reads the file)' : ''}`);
      for (const o of opts) { const m = (o.tokens || {})[`${use}-mesh`]; if (m != null && !(m in models)) errors.push(`option "${o.id}": ${use}-mesh "${m}" is not in data.models${near(String(m), Object.keys(models))}`); }
      const clips = Object.fromEntries(Object.entries(models).filter(([, s]) => isGlb(s)).map(([k, s]) => [k, glbClips(s)])), all = [...new Set(Object.values(clips).flat())];
      for (const o of opts) {
        const c = (o.tokens || {})[`${use}-clip`], m = (o.tokens || {})[`${use}-mesh`] ?? Object.keys(models)[0];
        if (c == null || c === 'none') continue;
        if (!all.includes(c)) errors.push(`option "${o.id}": ${use}-clip "${c}" is not an animation of any model (they have ${all.join(', ') || 'none'})${near(String(c), all)}`);
        else if (clips[m] && !clips[m].includes(c)) warns.push(`option "${o.id}": the model "${m}" has no "${c}" animation (it has ${clips[m].join(', ') || 'none'}), so it stands still`);
      }
    }
    if (name === 'table') { const t = (tag.match(/data-table=["']([^"']+)["']/) || [])[1]; if (!t || !cfg.data?.[t]) errors.push(`data-block="table" needs data-table naming an entry in config "data"${t ? ` (no "${t}")` : ''}`); }
    else if (name === 'controls') {
      const acts = ((tag.match(/data-acts=["']([^"']+)["']/) || [])[1] || '').split(/[\s,]+/).filter(Boolean);
      if (!acts.length) errors.push('a controls panel needs "controls": ["jump", "dash"], one choice token per action');
      for (const a of acts) if (!tokens[a]) errors.push(`controls: no token "${a}"; add "${a}": "A|B|X|Y|LB|RB|LT|RT|LS|RS|Up|Down|Left|Right|Start|Select|none =A"${near(a, Object.keys(tokens))}`);
      else { const bad = (tokens[a].options || []).map((o) => (o && typeof o === 'object' ? o.value : o)).filter((o) => !/^(A|B|X|Y|LB|RB|LT|RT|LS|RS|Up|Down|Left|Right|Start|Select|none)$/.test(o)); if (bad.length) warns.push(`controls: token "${a}" has ${bad.join(', ')}; buttons are A B X Y LB RB LT RT LS RS Up Down Left Right Start Select or none`); }
    }
else if (name === 'page') { /* its page is a panel's data-page, looked at above */ }
    else if (!use) errors.push(`data-block="${name}" needs data-use naming its tokens, like data-use="spark" with "spark": "${name === 'curve' ? 'motion' : name}" in tokens`);
    else if (!uses[use]) errors.push(`data-use="${use}": add "${use}": "${name === 'curve' ? 'motion' : name}" to tokens`);
    else if (name === 'curve' ? uses[use] !== 'motion' : uses[use] !== name) errors.push(`data-use="${use}" is a ${uses[use]} set, not ${name === 'curve' ? 'motion' : name}`);
    if (['particles', 'motion', 'curve', 'music', 'model', 'sprite', 'shake', 'transition', 'camera', 'popup', 'meter'].includes(name) && !cfg.loop) warns.push(`data-block="${name}" plays on the shared clock: give "loop" (seconds) in config`);
  }
  for (const e of exprs) for (const part of e.includes('{') ? [...e.matchAll(/\{([^{}]+)\}/g)].map((x) => x[1]) : [e]) {
    const v = evalExpr(part, env);
    if (typeof v === 'number' && Number.isNaN(v)) errors.push(`expression "${part}" does not work: use token names, numbers, + - * / ( ) ? : and min max round clamp lerp fixed contrast`);
  }
  const screens = [...new Set([...html.matchAll(/data-screen=["']([^"']+)["']/g)].map((x) => x[1]))];
  for (const g of html.matchAll(/data-go=["']([^"']+)["']/g)) if (g[1] !== 'back' && !screens.includes(g[1])) errors.push(`data-go="${g[1]}" names no data-screen${near(g[1], screens)}`);
  const tables = new Set([...html.matchAll(/data-table=["']([^"']+)["']/g)].map((x) => x[1]));
  for (const [name, d] of Object.entries(cfg.data || {})) {
    if (!tables.has(name)) continue; // sequences, maps and legends are checked with their blocks
    if (!Array.isArray(d.rows) || !d.rows.length) { errors.push(`data "${name}" needs rows`); continue; }
    for (const [ri, row] of d.rows.entries()) {
      const cells = { ...env };
      for (const [k, v] of Object.entries(row)) {
        cells[k] = typeof v === 'string' && v.startsWith('=') ? evalExpr(v.slice(1), env) : v;
        if (typeof cells[k] === 'number' && Number.isNaN(cells[k])) errors.push(`data "${name}" row ${ri + 1}: ${k} "${v}" does not work`);
      }
      for (const c of d.columns || []) {
        if (!c.key) { if (!ri) errors.push(`data "${name}": a column has no key`); continue; }
        if (!c.expr) continue;
        cells[c.key] = evalExpr(c.expr, cells);
        if (typeof cells[c.key] === 'number' && Number.isNaN(cells[c.key])) errors.push(`data "${name}" row ${ri + 1}, column ${c.key}: "${c.expr}" does not work`);
      }
    }
  }

  const mountsUsed = new Set([...html.matchAll(/data-mount=["']([^"']+)["']/g)].map((x) => x[1]));
  const mountsDef = new Set([...html.matchAll(/ReviewKit\.mount\(\s*["']([^"']+)["']/g)].map((x) => x[1]));
  for (const n of mountsUsed) if (!mountsDef.has(n)) errors.push(`data-mount="${n}" has no ReviewKit.mount("${n}", ...)`);
  if (/<script[^>]+src=["']https?:\/\/(?!cdnjs\.cloudflare\.com|cdn\.jsdelivr\.net|unpkg\.com)/i.test(html)) warns.push('scripts may only load from cdnjs, jsdelivr or unpkg on claude.ai');
  if (/<img[^>]+src=["']https?:/i.test(html)) warns.push('remote images do not load on claude.ai: ship them as files or data: URLs');

  const parts = [...new Set(Object.values(templates).flat())];
  return { errors, warns, info: { review: cfg.review, round: cfg.round || 1, options: opts.map((o) => o.id), tokens: Object.keys(tokens).length, parts, mounts: [...mountsDef], screens } };
}

function near(k, list) {
  const d = (a, b) => { const m = Array.from({ length: a.length + 1 }, (_, i) => [i]); for (let j = 1; j <= b.length; j++) m[0][j] = j; for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) m[i][j] = Math.min(m[i - 1][j] + 1, m[i][j - 1] + 1, m[i - 1][j - 1] + (a[i - 1] !== b[j - 1])); return m[a.length][b.length]; };
  const best = list.map((x) => [x, d(k, x)]).sort((a, b) => a[1] - b[1])[0];
  return best && best[1] <= 3 ? ` (did you mean "${best[0]}"?)` : '';
}

if (ran(import.meta.url)) {
  const file = process.argv[2];
  if (!file || file === '--help') { console[file ? 'log' : 'error']('usage: node tools/check.mjs <page.html>\n  For a page written by hand: errors and warnings, with what to change. review.mjs, show.mjs, set.mjs and pages.mjs check by themselves.'); process.exit(file ? 0 : 2); }
  if (/\.json$/i.test(file)) { console.error(`error: ${file} is a review.json: building it checks it (node tools/review.mjs ${file} <out folder>)`); process.exit(2); }
  const { errors, warns, info } = check(readFileSync(file, 'utf8'));
  for (const e of errors) console.log('error: ' + e);
  for (const w of warns) console.log('warn: ' + w);
  if (info.options) console.log(`${errors.length ? 'FAIL' : 'OK'} ${info.review} r${info.round}: options ${info.options.join(',')} | ${info.tokens} tokens | parts ${info.parts.join(',') || 'none'}${info.mounts.length ? ' | mounts ' + info.mounts.join(',') : ''}${info.screens.length ? ' | screens ' + info.screens.join(',') : ''}`);
  process.exit(errors.length ? 1 : 0);
}
