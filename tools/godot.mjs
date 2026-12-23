// Godot text resources (.tres) and scenes (.tscn), read and written with no editor running.
// A value's address is `<target>:<property>`: the target is a node path in a scene (`.` for the root,
// `Health/Label`), a sub-resource id (`StyleBoxFlat_1`), or `resource` for a .tres file's own properties.
// Godot reloads the file when its window gets focus.

/** A token's ~path ends at the first space, so spaces are written %20 (and % as %25), as the Unity bridge does. */
export const encPath = (p) => p.replace(/%/g, '%25').replace(/ /g, '%20');
export const decPath = (p) => p.replace(/%20/g, ' ').replace(/%25/g, '%');

const SECTION = /^\[(\w+)([^\]]*)\]\s*$/;
const ATTR = /(\w+)=("(?:[^"\\]|\\.)*"|[^\s\]]+)/g;
const PROP = /^([\w/]+)\s*=\s*(.*)$/;

/** Every one-line property in the file, with the target it belongs to. */
export function parseGodot(text) {
  const lines = text.split('\n'), props = [];
  let target = null;
  lines.forEach((line, i) => {
    const sec = SECTION.exec(line);
    if (sec) {
      const attrs = {};
      for (const m of sec[2].matchAll(ATTR)) attrs[m[1]] = m[2].replace(/^"|"$/g, '');
      target = sec[1] === 'node' ? (attrs.parent == null ? '.' : attrs.parent === '.' ? attrs.name : `${attrs.parent}/${attrs.name}`)
        : sec[1] === 'sub_resource' ? attrs.id : sec[1] === 'resource' ? 'resource' : null;
      return;
    }
    const m = target && PROP.exec(line);
    if (m) props.push({ target, key: m[1], raw: m[2].trim(), line: i });
  });
  return { lines, props };
}

const num = (v) => String(Math.round(v * 1e4) / 1e4);
const hex2 = (x) => Math.round(Math.max(0, Math.min(1, x)) * 255).toString(16).padStart(2, '0');
const COLOR = /^Color\(\s*([-\d.e]+)\s*,\s*([-\d.e]+)\s*,\s*([-\d.e]+)\s*(?:,\s*([-\d.e]+)\s*)?\)$/;

/** A Godot value as the page sees it: { type, value } or null when the page can't tweak it. */
export function readValue(raw) {
  if (raw === 'true' || raw === 'false') return { type: 'bool', value: raw === 'true' };
  if (/^-?\d+$/.test(raw)) return { type: 'int', value: +raw };
  if (/^-?\d*\.\d+(e[-+]?\d+)?$|^-?\d+e[-+]?\d+$/i.test(raw)) return { type: 'float', value: +raw };
  const c = COLOR.exec(raw);
  if (c) return { type: 'color', value: '#' + [c[1], c[2], c[3]].map((x) => hex2(+x)).join(''), alpha: c[4] == null ? null : +c[4] };
  if (/^"(?:[^"\\]|\\.)*"$/.test(raw)) return { type: 'text', value: JSON.parse(raw) };
  return null;
}

/** The page's value written the way Godot writes it, or null if it doesn't fit the old value's type. */
export function writeValue(old, text) {
  const was = readValue(old);
  if (!was) return null;
  if (was.type === 'bool') return text === 'true' || text === 'false' ? text : null;
  if (was.type === 'int') return /^-?\d+(\.0+)?$/.test(text) ? String(parseInt(text, 10)) : null;
  if (was.type === 'float') { const v = Number(text); return Number.isFinite(v) ? (Number.isInteger(v) ? v.toFixed(1) : String(v)) : null; }
  if (was.type === 'color') {
    const m = /^#?([0-9a-f]{6})$/i.exec(text);
    if (!m) return null;
    const ch = [0, 2, 4].map((i) => num(parseInt(m[1].slice(i, i + 2), 16) / 255));
    return `Color(${ch.join(', ')}${was.alpha == null ? '' : `, ${num(was.alpha)}`})`;
  }
  if (was.type === 'text') return JSON.stringify(String(text));
  return null;
}

/** Tokens for a review page, one per value the page can tweak (optionally only under one target). */
export function godotTokens(text, rel, only = '', max = 40) {
  const out = {}, kebab = (s) => s.replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '').toLowerCase();
  for (const p of parseGodot(text).props) {
    if (Object.keys(out).length >= max) break;
    if (only && p.target !== only) continue;
    const v = readValue(p.raw);
    if (!v) continue;
    let name = kebab((p.target === '.' || p.target === 'resource' ? '' : p.target.split('/').pop() + '-') + p.key.split('/').pop());
    while (out[name]) name += '-2';
    const group = p.target === '.' || p.target === 'resource' ? '' : ` @${p.target.split('/').pop().replace(/\s+/g, '_')}`;
    const where = ' ~' + encPath(`${rel}#${p.target}:${p.key}`);
    if (v.type === 'bool') out[name] = `bool =${v.value}${group}${where}`;
    else if (v.type === 'color') out[name] = `color =${v.value}${group}${where}`;
    else if (v.type === 'text') { if (v.value.length <= 60 && !/[\n_]/.test(v.value)) out[name] = `text =${v.value.replace(/\s/g, '_') || '_'}${group}${where}`; }
    else {
      const int = v.type === 'int', x = v.value, lo = Math.min(0, x * 2), hi = Math.max(int ? 10 : 1, Math.abs(x) * 3), span = hi - lo;
      out[name] = `${num(lo)}..${num(int ? Math.round(hi) : hi)}/${int ? 1 : span <= 2 ? 0.01 : span <= 20 ? 0.1 : 1} =${num(x)}${group}${where}`;
    }
  }
  return out;
}

/** Sets `target:prop` in the file text. Returns { text, was, now } or { why }. */
export function setGodot(text, field, value) {
  const colon = field.lastIndexOf(':');
  if (colon < 1) return { why: 'the field needs target:property' };
  const target = field.slice(0, colon), key = field.slice(colon + 1);
  const { lines, props } = parseGodot(text);
  const p = props.find((x) => x.target === target && x.key === key);
  if (!p) return { why: props.some((x) => x.target === target) ? 'not set in the file (Godot uses its default): set it by hand' : `no ${target} in the file` };
  const now = writeValue(p.raw, String(value));
  if (now == null) return { why: `"${value}" doesn't fit ${p.raw}` };
  if (now === p.raw) return { text, was: p.raw, now, same: true };
  lines[p.line] = lines[p.line].replace(/=\s*.*$/, () => '= ' + now);
  return { text: lines.join('\n'), was: p.raw, now };
}
