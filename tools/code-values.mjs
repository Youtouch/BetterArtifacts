// Values in code, read for a review page and written back in place: CSS custom properties (Tailwind's @theme too), SCSS and Less
// variables, theme objects in .ts and .js, and design token files (https://www.designtokens.org/tr/drafts/format/). Only the
// value's own characters change: comments, quotes, units, spacing and !default stay.
// A value's address is `file#where`: `styles.css#:root/--accent`, `_vars.scss#$gap`, `theme.ts#theme.colors.brand`, `tokens.json#color.brand`.
import { cssToHex, cssLike, componentsToHex, hexToComponents } from '../connect/color.mjs';

export const CODE = /\.(css|pcss|scss|less|[cm]?[jt]s|tokens|tokens\.json)$/i;
/** A .json file that holds design tokens: something in it has a $value. */
export const isTokens = (text) => /"\$value"\s*:/.test(text);
const kindOf = (rel, text) => (/\.(css|pcss|scss|less)$/i.test(rel) ? 'css' : /\.(json|tokens)$/i.test(rel) ? (isTokens(text) ? 'tokens' : 'json') : 'js');

// In a ~path, spaces end it, and = ; " ~ mean something in the feedback's APPLY line.
export const encField = (s) => s.replace(/[%\s=;"~]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase().padStart(2, '0')}`);
export const decField = (s) => s.replace(/%([0-9A-F]{2})/gi, (_, h) => String.fromCharCode(parseInt(h, 16)));

/* ---------- finding the values ---------- */
const flat = (s) => s.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/\s+/g, ' ').trim();
/** A block's name as it is compared: one space, no quotes in [attr="x"], no space around > and commas. */
export const blockName = (s) => flat(s).replace(/\[([^\]]*)\]/g, (_, a) => `[${a.replace(/["']/g, '').replace(/\s*([~|^$*]?=)\s*/, '$1').trim()}]`).replace(/\s*([>,])\s*/g, '$1').replace(/\(\s+|\s+\)/g, (x) => x.trim());
const quoted = (t, i) => { const q = t[i]; for (let j = i + 1; j < t.length; j++) { if (t[j] === '\\') j++; else if (t[j] === q) return j + 1; } return t.length; };

/** Every declaration in a stylesheet: { block, name, start, end } with the value's place in the text. */
function cssValues(text, rel) {
  const out = [], line = /\.(scss|less|pcss)$/i.test(rel), stack = [];
  let i = text.charCodeAt(0) === 0xfeff ? 1 : 0, from = i;
  const skip = (j) => { // a comment, a string or a bracket pair starting at j: where it ends, or j
    if (text.startsWith('/*', j)) { const e = text.indexOf('*/', j + 2); return e < 0 ? text.length : e + 2; }
    if (line && text.startsWith('//', j)) { const e = text.indexOf('\n', j); return e < 0 ? text.length : e; }
    if (text[j] === '"' || text[j] === "'") return quoted(text, j);
    if (text[j] === '\\') return j + 2;
    if (/^url\(\s*[^"'\s]/i.test(text.slice(j, j + 12)) && !/[\w-]/.test(text[j - 1] || '')) { const e = text.indexOf(')', j); return e < 0 ? text.length : e + 1; }
    if (text[j] === '(' || text[j] === '[' || ((text[j] === '#' || text[j] === '@') && text[j + 1] === '{')) {
      const open = text[j] === '(' || text[j] === '[' ? text[j] : '{', close = { '(': ')', '[': ']', '{': '}' }[open];
      for (let k = open === '{' ? j + 2 : j + 1; k < text.length;) { if (text[k] === close) return k + 1; const n = skip(k); k = n > k ? n : k + 1; }
      return text.length;
    }
    return j;
  };
  const start = (a, b) => { while (a < b) { const n = text.startsWith('/*', a) || (line && text.startsWith('//', a)) ? skip(a) : a; if (n > a) a = n; else if (/\s/.test(text[a])) a++; else break; } return a; };
  const decl = (a, b) => {
    a = start(a, b);
    const m = /^(--[^\s:;{}()]+|\$[\w-]+|@[\w-]+|[a-z-]+)\s*(?:\/\*[\s\S]*?\*\/\s*)?:/i.exec(text.slice(a, b));
    if (!m || (m[1][0] === '@' && !/\.less$/i.test(rel))) return;
    let s = start(a + m[0].length, b), e = b;
    // a comment after the value, and !important, !default and !global, stay where they are
    for (let k = s; k < b;) { const n = skip(k); if (text[k] === '!' || text.startsWith('/*', k) || (line && text.startsWith('//', k))) { if (text[k] === '!' || !start(k, b) || start(k, b) === b || text[start(k, b)] === '!') { e = k; break; } } k = n > k ? n : k + 1; }
    while (e > s && /\s/.test(text[e - 1])) e--;
    if (e > s) (text[s] === '(' && m[1][0] === '$' && text[e - 1] === ')' ? map(m[1], s + 1, e - 1) : out.push({ block: stack.join(' '), name: m[1], start: s, end: e }));
  };
  const map = (name, a, b) => { // $colors: (brand: #fff, sizes: (sm: 4px))
    for (let k = a, p = a; k <= b;) {
      if (k === b || text[k] === ',') {
        const s0 = start(p, k), m = /^(["']?)([\w-]+)\1\s*:/.exec(text.slice(s0, k));
        if (m) { const s = start(s0 + m[0].length, k); let e = k; while (e > s && /\s/.test(text[e - 1])) e--; const c = text.slice(s, e).search(/\s*(\/\/|\/\*)/); if (c > 0) e = s + c; if (text[s] === '(' && text[e - 1] === ')') map(`${name}.${m[2]}`, s + 1, e - 1); else if (e > s) out.push({ block: stack.join(' '), name: `${name}.${m[2]}`, start: s, end: e }); }
        p = ++k; continue;
      }
      const n = skip(k); k = n > k ? n : k + 1;
    }
  };
  while (i < text.length) {
    const c = text[i];
    if (c === '{') { stack.push(blockName(text.slice(start(from, i), i).replace(line ? /\/\/[^\n]*/g : /$^/, ''))); from = ++i; continue; }
    if (c === '}') { decl(from, i); stack.pop(); from = ++i; continue; }
    if (c === ';') { decl(from, i); from = ++i; continue; }
    const n = skip(i); i = n > i ? n : i + 1;
  }
  decl(from, i);
  return out;
}

/** Every literal in the objects of a script (or a JSON file): { path: [...], start, end, kind }. Code that isn't an object is passed over. */
function objectValues(text, json = false) {
  const T = [], word = /[\p{L}\p{N}_$]/u;
  for (let i = text.charCodeAt(0) === 0xfeff ? 1 : 0; i < text.length;) { // into words, strings, numbers and signs
    const c = text[i];
    if (/\s/.test(c)) { i++; continue; }
    if (text.startsWith('//', i)) { const e = text.indexOf('\n', i); i = e < 0 ? text.length : e; continue; }
    if (text.startsWith('/*', i)) { const e = text.indexOf('*/', i + 2); i = e < 0 ? text.length : e + 2; continue; }
    if (i === 0 && text.startsWith('#!')) { i = text.indexOf('\n'); if (i < 0) break; continue; }
    let e = i + 1, t = 'sign';
    if (c === '"' || c === "'") { e = quoted(text, i); t = 'string'; }
    else if (c === '`') { // a template: a string if nothing is put into it
      t = 'string';
      for (e = i + 1; e < text.length && text[e] !== '`'; e++) { if (text[e] === '\\') e++; else if (text.startsWith('${', e)) { t = 'other'; let d = 1; for (e += 2; e < text.length && d; e++) { if ('"\'`'.includes(text[e])) e = quoted(text, e) - 1; else if (text[e] === '{') d++; else if (text[e] === '}') d--; } e--; } }
      e++;
    } else if (/\d/.test(c) || (c === '.' && /\d/.test(text[i + 1] || ''))) { e = i + /^(?:0[xob][\da-f_]+|[\d_]*\.?[\d_]*(?:e[-+]?\d+)?)n?/i.exec(text.slice(i, i + 80))[0].length; t = 'number'; }
    else if (word.test(c)) { while (e < text.length && word.test(text[e])) e++; t = 'word'; }
    else if (c === '=' && text[i + 1] === '>') { e = i + 2; t = '=>'; }
    else if (c === '/') { // a regular expression where a value can start, a division elsewhere
      const p = T.at(-1);
      if (!p || (p.t === 'sign' && !')]}'.includes(p.s)) || p.t === '=>' || ['return', 'typeof', 'case'].includes(p.s)) { let set = false; for (; e < text.length && text[e] !== '\n'; e++) { if (text[e] === '\\') e++; else if (text[e] === '[') set = true; else if (text[e] === ']') set = false; else if (text[e] === '/' && !set) break; } e++; t = 'other'; }
    }
    T.push({ t, s: text.slice(i, e), a: i, b: e });
    i = e;
  }
  const out = [], is = (k, s) => T[k]?.t === 'sign' && T[k].s === s;
  const close = (k) => { let d = 0; for (; k < T.length; k++) if (T[k].t === 'sign') { if ('([{'.includes(T[k].s)) d++; else if (')]}'.includes(T[k].s) && !--d) return k; } return T.length; };
  const unq = (x) => { try { return x[0] === '"' ? JSON.parse(x) : x.slice(1, -1).replace(/\\(.)/g, '$1'); } catch { return x.slice(1, -1); } };
  // the value at k: writes it down if it is a literal or goes into it; returns where it ends (the comma or bracket after it)
  const value = (k, path) => {
    const end = (j) => { for (; j < T.length && !(T[j].t === 'sign' && ',;)]}'.includes(T[j].s)); j++) if (T[j].t === 'sign' && '([{'.includes(T[j].s)) j = close(j); return j; };
    while (T[k]?.t === 'word' && is(k + 1, '(') || (T[k]?.t === 'word' && is(k + 1, '.') && T[k + 2]?.t === 'word' && T[k + 3])) { // defineConfig({...}), Object.freeze({...})
      if (is(k + 1, '(')) { if (is(k + 2, '{')) object(k + 2, path); return end(close(k + 1) + 1); }
      k += 2;
    }
    const only = (j) => { const x = T[j]; return !x || (x.t === 'sign' && ',;)]}'.includes(x.s)) || (x.t === 'word' && (['as', 'satisfies'].includes(x.s) || (!json && /\n/.test(text.slice(T[j - 1].b, x.a))))); };
    if (is(k, '{')) { const z = object(k, path); return end(z + 1); }
    if (is(k, '[')) { let j = k + 1, n = 0; const z = close(k); while (j < z) { j = value(j, [...path, String(n++)]) + 1; } return end(z + 1); }
    const neg = is(k, '-') && T[k + 1]?.t === 'number' ? 1 : 0, x = T[k + neg];
    if (x && only(k + neg + 1)) {
      if (x.t === 'number' && !/n$|_|^0[xob]/i.test(x.s)) out.push({ path, start: T[k].a, end: x.b, kind: 'number' });
      else if (x.t === 'string') out.push({ path, start: x.a, end: x.b, kind: 'string', q: x.s[0] });
      else if (x.t === 'word' && /^(true|false)$/.test(x.s)) out.push({ path, start: x.a, end: x.b, kind: 'bool' });
    }
    return end(k);
  };
  const object = (k, path) => {
    const z = close(k);
    for (let j = k + 1; j < z;) {
      const x = T[j], key = x.t === 'string' ? unq(x.s) : ['word', 'number'].includes(x.t) ? x.s : null;
      if (key != null && is(j + 1, ':')) j = value(j + 2, [...path, key]) + 1;
      else { while (j < z && !is(j, ',')) j = T[j].t === 'sign' && '([{'.includes(T[j].s) ? close(j) + 1 : j + 1; j++; } // a method, a spread, a shorthand
    }
    return z;
  };
  if (json) { value(0, []); return out; }
  for (let k = 0; k < T.length; k++) { // only what stands at the top of the file
    if (T[k].t === 'sign' && '([{'.includes(T[k].s)) { k = close(k); continue; }
    if (T[k].t !== 'word') continue;
    let j = k, path = null;
    if (['const', 'let', 'var'].includes(T[k].s) && T[k + 1]?.t === 'word') { path = [T[k + 1].s]; j = k + 2; if (is(j, ':')) while (j < T.length && !is(j, '=') && !is(j, ';')) j = T[j].t === 'sign' && '([{'.includes(T[j].s) ? close(j) + 1 : j + 1; if (!is(j, '=')) continue; j++; }
    else if (T[k].s === 'export' && T[k + 1]?.s === 'default') { path = []; j = k + 2; }
    else if (T[k].s === 'module' && is(k + 1, '.') && T[k + 2]?.s === 'exports') { path = []; j = k + 3; if (is(j, '.') && T[j + 1]) { path = [T[j + 1].s]; j += 2; } if (!is(j, '=')) continue; j++; }
    else continue;
    value(j, path);
    k = j - 1; // a statement may end with no semicolon, so go on from its first word
  }
  return out;
}

/** Design tokens: { path, type, value, at } with the literals each $value is made of, by their path inside it ('' for a plain one). */
function tokenValues(text) {
  const doc = JSON.parse(text.replace(/^\uFEFF/, '')), lits = new Map(objectValues(text, true).map((x) => [JSON.stringify(x.path), x])), out = [];
  const walk = (o, path, type) => {
    if (!o || typeof o !== 'object' || Array.isArray(o)) return;
    type = typeof o.$type === 'string' ? o.$type : type;
    if ('$value' in o) {
      const at = {}, base = [...path, '$value'];
      const leaves = (v, p) => { const l = lits.get(JSON.stringify([...base, ...p])); if (l) at[p.join('.')] = l; else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) leaves(x, [...p, k]); };
      leaves(o.$value, []);
      out.push({ path, type: type || '', value: o.$value, at });
      return; // what else is inside a token describes it
    }
    for (const [k, x] of Object.entries(o)) if (!k.startsWith('$') || k === '$root') walk(x, [...path, k], type);
  };
  walk(doc, [], '');
  return out;
}

/* ---------- what a value is, on the page and in the file ---------- */
const DIM = /^([-+]?(?:\d+\.?\d*|\.\d+))(px|rem|em|ex|ch|lh|rlh|vw|vh|vmin|vmax|[sld]v[wh]|cqw|cqh|cqi|cqb|pt|pc|cm|mm|in|fr|ms|s|deg|turn|rad|hz|khz|dpi|dppx|x|%)?$/i;
/** A CSS value the page can change: { type, value, unit }, or null for one that follows another (var, calc, $x) or is a list of things. */
export function readCss(raw) {
  const s = raw.trim(), hex = cssToHex(s), d = DIM.exec(s);
  if (hex) return { type: 'color', value: hex };
  if (d) return { type: 'number', value: +d[1], unit: (d[2] || '').toLowerCase() };
  if (/^(true|false)$/.test(s)) return { type: 'bool', value: s === 'true' };
  if (/\b(var|calc|env|min|max|clamp|theme|map-get|darken|lighten|color-mix|light-dark|url)\(|[$@{}]|\.\$|^(initial|inherit|unset|revert|none)$/i.test(s) || /[\n;]/.test(s)) return null;
  return { type: 'text', value: s };
}
const tidy = (v) => String(+(+v).toFixed(6));
/** The page's value in the old value's own form (its unit, its color notation), or { why }. */
export function writeCss(old, text, name = '') {
  const was = readCss(old), t = String(text).trim();
  if (!was) return { why: `${old.trim().slice(0, 60)} follows other values: change it by hand` };
  if (was.type === 'color') { const hex = cssToHex(t), now = hex && cssLike(old, hex); return now ? { now: cssToHex(old) === hex ? old : now } : { why: `"${t}" can't be written the way ${old} is` }; }
  if (was.type === 'number') {
    const d = DIM.exec(t), unit = DIM.exec(old.trim())[2] || '';
    if (!d || (d[2] && d[2].toLowerCase() !== was.unit)) return { why: `"${t}" is not a number${was.unit ? ` in ${was.unit}` : ''}` };
    if (+d[1] === was.value) return { now: old };
    // a bare 0 may stand for any unit
    if (!was.unit && was.value === 0 && name && !/opacity|alpha|z-?index|layer|order|weight|scale|leading|line-?height|ratio|flex|grow|shrink|count|columns|steps/i.test(name)) return { why: `it is 0 with no unit, so ${tidy(d[1])} could be px or rem: set it by hand` };
    let n = tidy(d[1]);
    if (/^[-+]?\./.test(old.trim())) n = n.replace(/^(-?)0\./, '$1.');
    return { now: n + unit };
  }
  if (was.type === 'bool') return /^(true|false)$/.test(t) ? { now: t } : { why: `"${t}" is not true or false` };
  if (!t || /[;{}\n\r\f]|\/\*|\*\/|\/\//.test(t) || (t.match(/["']/g) || []).length % 2 || t.split('(').length !== t.split(')').length) return { why: `"${t.slice(0, 60)}" would break the file` };
  return { now: t };
}
const quoteLike = (q, s) => (q === '"' ? JSON.stringify(s) : q + s.replace(/[\\`']/g, (c) => (c === '\\' || c === q ? `\\${c}` : c)).replace(/\$\{/g, q === '`' ? '\\${' : '${').replace(/\n/g, '\\n').replace(/\r/g, '\\r') + q);
const unquote = (l) => (l.q === '"' ? JSON.parse(l.raw) : l.raw.slice(1, -1).replace(/\\n/g, '\n').replace(/\\r/g, '\r').replace(/\\(.)/g, '$1'));

// Every value the page could change, whatever the file: { name, field, group, v: { type, value, unit }, set(text) -> { edits } or { why } }
function entries(text, rel) {
  const kind = kindOf(rel, text), at = (l) => text.slice(l.start, l.end);
  if (kind === 'css') {
    return cssValues(text, rel).map((d) => ({ name: d.name, block: d.block, raw: at(d), v: readCss(at(d)), set: (t) => { const r = writeCss(at(d), t, d.name); return r.why ? r : { edits: [{ ...d, now: r.now }], was: at(d), now: r.now }; } }));
  }
  const literal = (l) => {
    const raw = at(l);
    if (l.kind === 'bool') return { v: { type: 'bool', value: raw === 'true' }, set: (t) => (/^(true|false)$/.test(t) ? { edits: [{ ...l, now: t }], was: raw, now: t } : { why: `"${t}" is not true or false` }) };
    if (l.kind === 'number') return { v: { type: 'number', value: +raw, unit: '' }, set: (t) => (t.trim() && Number.isFinite(+t) ? { edits: [{ ...l, now: +t === +raw ? raw : tidy(t) }], was: raw, now: +t === +raw ? raw : tidy(t) } : { why: `"${t}" is not a number` }) };
    let s;
    try { s = unquote({ ...l, raw }); } catch { return { v: null, set: () => ({ why: 'text this tool can\'t read: change it by hand' }) }; }
    const v = readCss(s) || (/[{$]|\b(var|calc)\(/.test(s) ? null : { type: 'text', value: s });
    return { v, set: (t) => { if (!v) return { why: `${s.slice(0, 60)} follows other values: change it by hand` }; const r = v.type === 'text' ? { now: String(t) } : writeCss(s, t); return r.why ? r : { edits: [{ ...l, now: r.now === s ? raw : quoteLike(l.q, r.now) }], was: raw, now: quoteLike(l.q, r.now) }; } };
  };
  if (kind === 'js') return objectValues(text).map((l) => ({ path: l.path, name: l.path.join('.'), raw: at(l), ...literal(l) }));
  if (kind === 'json') return objectValues(text, true).map((l) => ({ path: l.path, name: l.path.join('.'), raw: at(l), ...literal(l) }));
  return tokenValues(text).map((k) => ({ path: k.path, name: k.path.join('.'), raw: JSON.stringify(k.value), ...tokenLiteral(k, text, literal) }));
}
// One design token. The 2025 format writes a color as { colorSpace, components, alpha, hex } and a size as { value, unit }; files
// made before it have "#ff8800" and "16px". Whichever it is, stays.
function tokenLiteral({ type, value, at }, text, literal) {
  const no = (why) => ({ v: null, set: () => ({ why }) }), was = JSON.stringify(value);
  if (typeof value === 'string' && /^\{.*\}$/.test(value)) return no(`it follows ${value}: change that one`);
  if (value === null || typeof value !== 'object') { const r = at[''] ? literal(at['']) : no('a value this tool can\'t read'); return ['string', 'fontFamily', 'fontWeight', 'strokeStyle', ''].includes(type) || r.v?.type !== 'text' ? r : no(`a ${type || 'value'} written as text: change it by hand`); }
  if (type === 'color' && Array.isArray(value.components)) {
    const hex = componentsToHex(value.colorSpace, value.components, value.alpha) || (/^#[0-9a-f]{6}$/i.test(value.hex || '') ? value.hex.toLowerCase() : '');
    if (!hex) return no(`a color in ${value.colorSpace}: change it by hand`);
    return { v: { type: 'color', value: hex }, set: (t) => {
      const h = cssToHex(t), c = h && hexToComponents(h, value.colorSpace), parts = [0, 1, 2].map((i) => at[`components.${i}`]);
      if (!c || parts.some((x) => !x)) return { why: h ? `a color in ${value.colorSpace}: change it by hand` : `"${t}" is not a color` };
      if (h === hex) return { edits: [], was, now: was };
      const a = h.length === 9 ? +(parseInt(h.slice(7), 16) / 255).toFixed(2) : 1;
      if (a < 1 && !at.alpha) return { why: 'the token has no "alpha", so a see-through color doesn\'t fit: add it by hand' };
      let nums = null; // as few decimals as give this color
      for (let d = 3; d < 9 && !nums; d++) { const n = c.map((x) => +x.toFixed(d)); if (componentsToHex(value.colorSpace, n) === h.slice(0, 7)) nums = n; }
      const edits = parts.map((l, i) => ({ ...l, now: String(Object.is(nums[i], -0) ? 0 : nums[i]) }));
      if (at.alpha) edits.push({ ...at.alpha, now: String(a) });
      if (at.hex) edits.push({ ...at.hex, now: JSON.stringify(/[A-F]/.test(value.hex) ? h.slice(0, 7).toUpperCase() : h.slice(0, 7)) });
      return { edits, was: hex, now: h };
    } };
  }
  if (at.value?.kind === 'number' && typeof value.unit === 'string') {
    const unit = value.unit;
    return { v: { type: 'number', value: value.value, unit }, set: (t) => { const d = DIM.exec(String(t).trim()); return d && (!d[2] || d[2].toLowerCase() === unit) ? { edits: [{ ...at.value, now: tidy(d[1]) }], was: `${value.value}${unit}`, now: `${tidy(d[1])}${unit}` } : { why: `"${t}" is not a number in ${unit}` }; } };
  }
  return no(`a ${type || 'value'} made of several values: change it by hand`);
}

/* ---------- addresses ---------- */
// @layer says when a block counts, not where, so :root in @layer base is still :root
const short = (b) => b.replace(/@layer [\w.-]+ ?/g, '').trim();
const inBlock = (e, want) => { const w = blockName(want); return e.block === w || short(e.block) === w; };
const listed = (e, want) => { const w = blockName(want); return short(e.block).split(',').includes(w); };
const pathIs = (e, want) => e.name === want || (e.path?.length > 1 && e.path.slice(1).join('.') === want);
const base = (b) => /^(|:root|html|:host|@theme( [a-z ()-]+)?|(:root|:host|html)(,(:root|:host|html))+)$/.test(short(b));

/** The values one section holds. For a stylesheet with none named: its variables outside any theme or media query. */
function pick(all, rel, section) {
  if (!all.length || all[0].block === undefined) return section ? all.filter((e) => pathIs(e, section) || e.name.startsWith(`${section}.`) || (e.path.length > 1 && e.path.slice(1).join('.').startsWith(`${section}.`))) : all;
  const vars = all.filter((e) => /^(--|[$@])/.test(e.name));
  if (!section) { const top = vars.filter((e) => base(e.block)); return top.length ? top : new Set(vars.map((e) => e.block)).size === 1 ? vars : []; }
  if (/^[$@]/.test(section) && !/[\s/{(]/.test(section)) { const m = vars.filter((e) => e.name.startsWith(`${section}.`)); if (m.length) return m; }
  const own = all.filter((e) => inBlock(e, section));
  return own.length ? own : all.filter((e) => listed(e, section));
}
/** The blocks of a stylesheet that set variables beside the ones read when none is named: themes, media queries. */
export const codeBlocks = (text, rel) => (kindOf(rel, text) === 'css' ? [...new Set(entries(text, rel).filter((e) => /^(--|[$@])/.test(e.name) && !base(e.block)).map((e) => short(e.block)))] : []);

const UNITS = { px: 'px', ms: 'ms', s: 's', deg: 'deg', '%': '%', hz: 'hz' };
const num = (v) => String(+(+v).toFixed(4));
/** Tokens for a review page, as jsonTokens gives them: one per value the page can change, each with its ~path. */
export function codeTokens(text, rel, section = '', max = 40) {
  const all = entries(text, rel), css = all[0]?.block !== undefined, from = pick(all, rel, section), out = {};
  // `theme.` in front of every name says nothing, nor does the section that was asked for
  const root = section || (!css && from.length && from.every((e) => e.path.length > 1 && e.path[0] === from[0].path[0]) ? from[0].path[0] : '');
  const label = (e) => (css ? e.name.replace(/^(--|[$@])/, '') : (e.name.startsWith(`${root}.`) ? e.name.slice(root.length + 1) : e.path.slice(1).join('.').startsWith(`${root}.`) ? e.path.slice(1).join('.').slice(root.length + 1) : e.name)).replace(/\.?\$root$/, '') || e.name;
  const names = from.map((e) => (css ? label(e).split(/[-.]/)[0] : label(e).includes('.') ? label(e).split('.')[0] : '')), many = (g) => g && names.filter((x) => x === g).length > 1;
  from.forEach((e, i) => {
    if (!e.v || Object.keys(out).length >= max) return;
    if (from.filter((x) => x.name === e.name && x.block === e.block).length > 1) return; // set twice in one block: which one counts can't be written back
    let name = label(e).replace(/([a-z0-9])([A-Z])/g, '$1-$2').replace(/[^A-Za-z0-9]+/g, '-').replace(/^-+|-+$/g, '').toLowerCase() || 'value';
    if (/^\d/.test(name)) name = `v-${name}`;
    const first = name;
    for (let k = 2; out[name]; k++) name = `${first}-${k}`;
    const block = css && (all.filter((x) => x.name === e.name && short(x.block) === short(e.block)).length > 1 ? e.block : short(e.block));
    const field = css ? (block ? `${block}/${e.name}` : e.name) : e.name;
    const tail = `${many(names[i]) ? ` @${names[i].replace(/^[a-z]/, (c) => c.toUpperCase()).replace(/\s+/g, '_')}` : ''} ~${encField(rel)}#${encField(field)}`;
    const { type, value: v, unit = '' } = e.v;
    if (type === 'color') out[name] = `color =${v}${tail}`;
    else if (type === 'bool') out[name] = `bool =${v}${tail}`;
    else if (type === 'text') { if (v.length <= 60 && !/[\n_]/.test(v) && v.trim()) out[name] = `text =${v.replace(/\s/g, '_')}${tail}`; }
    else {
      const whole = Number.isInteger(v) && !['rem', 'em', 's'].includes(unit), weight = /weight/i.test(name) && v >= 100 && v <= 950, part = v >= 0 && v <= 1 && /opacity|alpha/i.test(name);
      const lo = weight ? 100 : Math.min(0, v * 2), hi = weight ? 900 : part ? 1 : Math.max(whole ? 10 : 1, Math.abs(v) * 3), span = hi - lo;
      const step = weight ? 100 : whole && !part ? 1 : Math.min(span <= 2 ? 0.01 : span <= 20 ? 0.1 : 1, 10 ** -Math.min(4, (num(v).split('.')[1] || '').length));
      out[name] = `${UNITS[unit] ? `${UNITS[unit]} ` : ''}${num(lo)}..${num(whole ? Math.round(hi) : hi)}/${num(step)} =${num(v)}${tail}${unit && !UNITS[unit] ? ` ?In ${unit}` : ''}`;
    }
  });
  return out;
}

/** Sets one value in the file's text, changing nothing else. Returns { text, was, now } or { why }. */
export function setCode(text, field, value, rel) {
  let all;
  try { all = entries(text, rel); } catch (e) { return { why: `the file can't be read: ${e.message}` }; }
  const css = kindOf(rel, text) === 'css', where = (e) => (short(e.block) || 'the top of the file');
  let hit;
  if (css) {
    const cut = field.lastIndexOf('/'), name = field.slice(cut + 1), block = cut < 0 ? null : field.slice(0, cut), same = all.filter((e) => e.name === name);
    hit = block === null ? same : same.filter((e) => e.block === blockName(block));
    if (block !== null && !hit.length) hit = same.filter((e) => inBlock(e, block));
    if (block !== null && !hit.length) hit = same.filter((e) => listed(e, block));
    if (block === null && hit.length > 1 && hit.filter((e) => !e.block).length === 1) hit = hit.filter((e) => !e.block); // $gap at the top, and one inside a mixin
    if (!hit.length) return { why: same.length ? `${name} is not set in ${block}, only in ${[...new Set(same.map(where))].join(' and ')}` : `no ${name} in the file` };
    if (hit.length > 1) return { why: new Set(hit.map((e) => e.block)).size > 1 ? `${name} is set in ${[...new Set(hit.map(where))].join(' and ')}: name the block, like ${short(hit[0].block) || ':root'}/${name}` : `${name} is set ${hit.length} times in ${where(hit[0])}: change it by hand` };
  } else {
    const want = field.replace(/\.\$value$/, '');
    hit = all.filter((e) => e.name === want);
    if (!hit.length) hit = all.filter((e) => pathIs(e, want));
    if (!hit.length) return { why: 'no such field with a plain value' };
    if (hit.length > 1) return { why: `${want} is there ${hit.length} times: change it by hand` };
  }
  const e = hit[0], r = e.set(String(value));
  if (r.why) return { why: r.why };
  let out = text;
  for (const x of [...r.edits].sort((a, b) => b.start - a.start)) out = out.slice(0, x.start) + x.now + out.slice(x.end);
  if (out === text) return { text, was: r.was, now: r.now, same: true };
  // read it again: everything else must be as it was, and this value the new one
  const i = all.indexOf(e);
  let after;
  try { after = entries(out, rel); } catch { after = []; }
  if (after.length !== all.length || after.some((x, k) => k !== i && (x.raw !== all[k].raw || x.name !== all[k].name || x.block !== all[k].block))) return { why: `"${String(value).slice(0, 60)}" would change more than this value: set it by hand` };
  return { text: out, was: r.was, now: r.now };
}
