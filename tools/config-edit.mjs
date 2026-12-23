// Puts one entry into somebody's config file and takes it out again, without touching any other byte: JSON with
// comments and trailing commas (.mcp.json, settings.json, opencode.jsonc…), TOML (Codex) and Markdown (AGENTS.md).
// Used by tools/setup.mjs. Every function throws an Error with a sentence a person can act on when the file can't be
// changed safely.
import { existsSync, realpathSync } from 'node:fs';
import { resolve, relative, dirname, basename, isAbsolute, join } from 'node:path';

/** Whether a file, there or not yet, is inside a folder once every link on the way is followed. */
export function inside(folder, file) {
  const root = realpathSync(resolve(folder)), rest = [];
  let real = resolve(root, file);
  while (!existsSync(real)) { if (dirname(real) === real) return false; rest.unshift(basename(real)); real = dirname(real); } // a drive that isn't there
  const rel = relative(root, join(realpathSync(real), ...rest));
  return rel !== '..' && !/^\.\.[\\/]/.test(rel) && !isAbsolute(rel);
}

/* JSON with comments: where everything is, so a change can be a cut or an insert. */
const gap = (s, i) => { // past white space and comments
  for (;;) {
    while (i < s.length && /\s|\uFEFF/.test(s[i])) i++;
    if (s.startsWith('//', i)) { while (i < s.length && s[i] !== '\n') i++; continue; }
    if (s.startsWith('/*', i)) { const e = s.indexOf('*/', i + 2); if (e < 0) throw new Error('a comment has no end'); i = e + 2; continue; }
    return i;
  }
};
const lineAt = (s, i) => s.slice(0, i).split('\n').length;
export function parseJsonc(s) {
  const bad = (i, what) => { throw new Error(`line ${lineAt(s, i)}: ${what}`); };
  const string = (i) => {
    let e = i + 1;
    while (e < s.length && s[e] !== '"') { if (s[e] === '\n') bad(i, 'a text has no closing quote'); e += s[e] === '\\' ? 2 : 1; }
    if (s[e] !== '"') bad(i, 'a text has no closing quote');
    try { return { end: e + 1, value: JSON.parse(s.slice(i, e + 1)) }; } catch { return bad(i, 'a text JSON cannot read'); }
  };
  const value = (i) => {
    if (s[i] === '"') { const r = string(i); return { type: 'text', start: i, ...r }; }
    if (s[i] === '{' || s[i] === '[') {
      const map = s[i] === '{', close = map ? '}' : ']', node = { type: map ? 'object' : 'array', start: i, items: [] };
      let p = gap(s, i + 1);
      while (s[p] !== close) {
        const item = { start: p };
        if (map) {
          if (s[p] !== '"') bad(p, p < s.length ? `expected a "name", found ${s[p]}` : 'the file ends too early');
          const k = string(p);
          item.key = k.value;
          p = gap(s, k.end);
          if (s[p] !== ':') bad(p, `expected : after "${item.key}"`);
          p = gap(s, p + 1);
        }
        item.value = value(p);
        p = gap(s, item.end = item.value.end);
        node.items.push(item);
        if (s[p] === ',') { item.comma = p; p = gap(s, p + 1); } else if (s[p] !== close) bad(p, p < s.length ? `expected , or ${close}` : 'the file ends too early');
      }
      node.end = p + 1;
      node.value = map ? Object.fromEntries(node.items.map((x) => [x.key, x.value.value])) : node.items.map((x) => x.value.value);
      return node;
    }
    const m = /^(?:true|false|null|-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?)(?![\w.])/.exec(s.slice(i, i + 40));
    if (!m) bad(Math.min(i, s.length - 1), i < s.length ? 'not JSON here' : 'the file ends too early');
    return { type: 'plain', start: i, end: i + m[0].length, value: JSON.parse(m[0]) };
  };
  const root = value(gap(s, 0)), rest = gap(s, root.end);
  if (rest < s.length) bad(rest, 'something after the end');
  return root;
}
const child = (node, k) => {
  const all = node.items.filter((x) => x.key === k);
  if (all.length > 1) throw new Error(`"${k}" is there twice`);
  return all[0];
};
/** The value at a path of names, or undefined. */
export function jsonGet(text, path) {
  if (!text.trim()) return undefined;
  let v = parseJsonc(text).value;
  for (const k of path) { if (v === null || typeof v !== 'object' || !Object.hasOwn(v, k)) return undefined; v = v[k]; }
  return v;
}

// Short lists on one line, everything else one thing a line: how people write these files by hand.
const flatly = (v) => (v && typeof v === 'object' ? (Array.isArray(v) ? `[${v.map(flatly).join(', ')}]` : !Object.keys(v).length ? '{}' : `{ ${Object.entries(v).map(([k, x]) => `${JSON.stringify(k)}: ${flatly(x)}`).join(', ')} }`) : JSON.stringify(v));
export const pretty = (v, unit = '  ', pad = '') => {
  const list = Array.isArray(v), all = v && typeof v === 'object' ? Object.entries(v) : [];
  if (!all.length || (list && v.every((x) => x === null || typeof x !== 'object'))) return flatly(v);
  return `${list ? '[' : '{'}\n${all.map(([k, x]) => `${pad}${unit}${list ? '' : `${JSON.stringify(k)}: `}${pretty(x, unit, pad + unit)}`).join(',\n')}\n${pad}${list ? ']' : '}'}`;
};
const eolOf = (s) => (/\r\n/.test(s) ? '\r\n' : '\n');
const lead = (s, i) => /^[ \t]*/.exec(s.slice(s.lastIndexOf('\n', i - 1) + 1, i))[0];
// The end of the last thing before `to` that isn't white space (a comment counts as a thing).
const before = (s, to) => { let i = to; while (i > 0 && /\s/.test(s[i - 1])) i--; return i; };
const own = (s, i) => /^\s*$/.test(s.slice(s.lastIndexOf('\n', i - 1) + 1, i)) && s.lastIndexOf('\n', i - 1) >= 0; // starts its line

/**
 * Adds `value` at a path (a list of names; the last can be null for "one more in this list").
 * Returns { text, ins }: the new text, and what was put in as [place in the new text, length], so it can be undone exactly.
 */
export function jsonAdd(text, path, value) {
  const eol = eolOf(text), unit = /^([ \t]+)["\]}[{]/m.exec(text)?.[1] || '  ';
  const words = (v, base, flat) => (flat ? flatly(v) : pretty(v, unit).split('\n').join(eol + base));
  let node = parseJsonc(text), i = 0;
  for (; i < path.length - 1 && node.type === 'object'; i++) { const c = child(node, path[i]); if (!c) break; node = c.value; }
  const list = path[i] === null;
  if (node.type !== (list ? 'array' : 'object')) throw new Error(`${path.slice(0, i).map((k) => `"${k}"`).join(' > ') || 'the top of the file'} is not ${list ? 'a list' : 'a { } block'}`);
  const key = path[i];
  if (!list && child(node, key)) throw new Error(`"${key}" is there already`);
  for (const k of path.slice(i + 1).reverse()) value = k === null ? [value] : { [k]: value };
  const last = node.items.at(-1), close = node.end - 1, at = Math.max(node.start + 1, before(text, close));
  const flat = !!last && !own(text, last.start), base = lead(text, node.start);
  const pad = last && !flat ? lead(text, last.start) : base + unit, name = list ? '' : `${JSON.stringify(key)}: `;
  const puts = [];
  if (last && last.comma === undefined) puts.push([last.end, ',']);
  let put = flat ? `${/\s$/.test(text.slice(0, at)) ? '' : ' '}${name}${words(value, '', true)}` : `${eol}${pad}${name}${words(value, pad)}`;
  if (last?.comma !== undefined) put += ',';
  if (!last && !text.slice(at, close).includes('\n')) put += eol + base;
  if (flat && /\/\/[^\n]*$/.test(text.slice(last.end, at))) put = `${eol}${put}`; // a // comment would swallow it
  puts.push([at, put]);
  const ins = [];
  let shift = 0;
  for (const [p, t] of puts) { text = text.slice(0, p + shift) + t + text.slice(p + shift); ins.push([p + shift, t.length]); shift += t.length; }
  parseJsonc(text); // what is written must still be readable
  return { text, ins };
}
const cut = (s, a, b) => s.slice(0, a) + s.slice(b);
/** Takes the thing at a path out, with its comma. In a list the last of the path is its number. */
export function jsonRemove(text, path) {
  let node = parseJsonc(text);
  for (const k of path.slice(0, -1)) node = (typeof k === 'number' ? node.items[k] : child(node, k)).value;
  const k = path.at(-1), n = typeof k === 'number' ? k : node.items.indexOf(child(node, k)), item = node.items[n];
  const from = before(text, item.start), last = n === node.items.length - 1;
  let out = cut(text, from, item.comma !== undefined ? item.comma + 1 : item.end);
  const prev = node.items[n - 1];
  if (last && prev && item.comma === undefined) out = cut(out, prev.comma, prev.comma + 1);
  parseJsonc(out);
  return out;
}
/** Puts another value where one is. */
export function jsonReplace(text, path, value) {
  let node = parseJsonc(text);
  for (const k of path) node = (typeof k === 'number' ? node.items[k] : child(node, k)).value;
  const flat = !text.slice(node.start, node.end).includes('\n'), unit = /^([ \t]+)["\]}[{]/m.exec(text)?.[1] || '  ';
  const t = flat ? flatly(value) : pretty(value, unit).split('\n').join(eolOf(text) + lead(text, node.start));
  return text.slice(0, node.start) + t + text.slice(node.end);
}

/* A block of lines between two marks, for TOML and Markdown: it goes at the end of the file. */
export function blockAdd(text, block) {
  const eol = eolOf(text), put = `${text && !text.endsWith('\n') ? eol : ''}${text.trim() ? eol : ''}${block.split('\n').join(eol)}${eol}`;
  return { text: text + put, ins: [[text.length, put.length]] };
}
/** Where the block is: [start, end], or null. More than one, or half of one, is an error. */
export function blockAt(text, first, last) {
  const a = text.indexOf(first), b = text.indexOf(last);
  if (a < 0 && b < 0) return null;
  if (a < 0 || b < a || text.indexOf(first, a + 1) >= 0 || text.indexOf(last, b + 1) >= 0) throw new Error(`the marks "${first}" and "${last}" don't pair up`);
  return [a, b + last.length];
}
export function blockRemove(text, first, last) {
  const at = blockAt(text, first, last);
  if (!at) return text;
  let [a, b] = at;
  if (text.startsWith('\r\n', b)) b += 2; else if (text[b] === '\n') b++;
  const blank = /(\r?\n)\r?\n$/.exec(text.slice(0, a)); // the empty line that was put before it
  if (blank) a -= blank[0].length - blank[1].length; else if (/^\r?\n$/.test(text.slice(0, a))) a = 0;
  return cut(text, a, b);
}
export const blockReplace = (text, first, last, block) => { const [a, b] = blockAt(text, first, last); return text.slice(0, a) + block.split('\n').join(eolOf(text)) + text.slice(b); };

/**
 * Whether a TOML file has [mcp_servers.<name>] (or the same said another way), and that a table can be added at its end.
 * It reads the names of tables and keys only, stepping over texts, comments and lists that go on for several lines.
 */
export function tomlHasServer(text, name) {
  let i = 0, table = [], found = false, depth = 0;
  const err = (at, what) => { throw new Error(`line ${lineAt(text, at)}: ${what}`); };
  const skipText = (p) => {
    const q = text[p], long = text.startsWith(q.repeat(3), p), end = long ? q.repeat(3) : q;
    let e = p + end.length;
    for (;;) {
      if (e >= text.length || (!long && text[e] === '\n')) err(p, 'a text has no closing quote');
      if (q === '"' && text[e] === '\\') { e += 2; continue; }
      if (text.startsWith(end, e)) { e += end.length; while (long && text[e] === q) e++; return e; }
      e++;
    }
  };
  const names = (p, stop) => { // a.b."c d" up to the stop sign
    const out = [];
    for (;;) {
      while (/[ \t]/.test(text[p])) p++;
      if (text[p] === '"' || text[p] === "'") { const e = skipText(p); out.push(text.slice(p + 1, e - 1)); p = e; } else {
        const m = /^[\w-]+/.exec(text.slice(p, p + 200));
        if (!m) err(p, 'not TOML here');
        out.push(m[0]); p += m[0].length;
      }
      while (/[ \t]/.test(text[p])) p++;
      if (text[p] === '.') { p++; continue; }
      if (!text.startsWith(stop, p)) err(p, `expected ${stop}`);
      return [out, p + stop.length];
    }
  };
  while (i < text.length) {
    if (/[\s\uFEFF]/.test(text[i])) { i++; continue; }
    if (text[i] === '#') { while (i < text.length && text[i] !== '\n') i++; continue; }
    let key;
    if (text[i] === '[') { const two = text[i + 1] === '['; [table, i] = names(i + (two ? 2 : 1), two ? ']]' : ']'); key = table; } else {
      const at = i;
      [key, i] = names(i, '=');
      key = [...table, ...key];
      while (/[ \t]/.test(text[i])) i++;
      if (key[0] === 'mcp_servers' && key.length === 1) err(at, 'mcp_servers is written as one { } value, which a table can\'t be added to');
      for (depth = 0; i < text.length && !(text[i] === '\n' && !depth);) { // the value
        if (text[i] === '"' || text[i] === "'") { i = skipText(i); continue; }
        if (text[i] === '#') { while (i < text.length && text[i] !== '\n') i++; continue; }
        if ('[{'.includes(text[i])) depth++;
        if (']}'.includes(text[i])) depth--;
        i++;
      }
      if (depth) err(at, 'a list or { } has no end');
    }
    if (key[0] === 'mcp_servers' && key[1] === name) found = true;
  }
  return found;
}
