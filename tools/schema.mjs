// A small JSON Schema validator with no dependencies, for the Review Format schemas in schemas/.
// It covers the part of JSON Schema 2020-12 those schemas use: type, enum, const, required, properties,
// patternProperties, additionalProperties, propertyNames, items, prefixItems, min/maxItems, min/maxLength,
// pattern, minimum, maximum, exclusiveMinimum, exclusiveMaximum, allOf, anyOf, oneOf, not, if/then/else,
// $ref to "#/$defs/..." or "#", and $defs. Keywords it does not know are ignored, as the spec allows for
// annotations. Any full JSON Schema 2020-12 validator gives the same answers on these schemas.
//
//   import { validate } from './schema.mjs';
//   const errors = validate(schema, value);   // [] when valid; else [{ path: '/options/0/id', message }]

const typeOf = (v) => (v === null ? 'null' : Array.isArray(v) ? 'array' : typeof v);
const isType = (v, t) => (t === 'integer' ? Number.isInteger(v) : t === 'number' ? typeof v === 'number' && Number.isFinite(v) : typeOf(v) === t);
const ptr = (p, k) => `${p}/${String(k).replace(/~/g, '~0').replace(/\//g, '~1')}`;
const equal = (a, b) => {
  if (a === b) return true;
  if (typeOf(a) !== typeOf(b) || typeof a !== 'object' || a === null) return false;
  if (Array.isArray(a)) return a.length === b.length && a.every((x, i) => equal(x, b[i]));
  const ka = Object.keys(a), kb = Object.keys(b);
  return ka.length === kb.length && ka.every((k) => Object.hasOwn(b, k) && equal(a[k], b[k]));
};

function resolveRef(root, ref) {
  if (ref === '#') return root;
  if (!ref.startsWith('#/')) throw new Error(`only local $ref values are supported, got "${ref}"`);
  let s = root;
  for (const part of ref.slice(2).split('/').map((x) => decodeURIComponent(x).replace(/~1/g, '/').replace(/~0/g, '~'))) {
    if (s == null || typeof s !== 'object' || !(part in s)) throw new Error(`$ref "${ref}" points nowhere`);
    s = s[part];
  }
  return s;
}

function check(root, schema, v, path, out) {
  if (schema === true || schema == null) return;
  if (schema === false) { out.push({ path, message: 'no value is allowed here' }); return; }
  if (schema.$ref) check(root, resolveRef(root, schema.$ref), v, path, out);
  if (schema.type) {
    const types = [].concat(schema.type);
    if (!types.some((t) => isType(v, t))) { out.push({ path, message: `should be ${types.join(' or ')}, got ${typeOf(v)}` }); return; }
  }
  if ('const' in schema && !equal(v, schema.const)) out.push({ path, message: `should be ${JSON.stringify(schema.const)}` });
  if (schema.enum && !schema.enum.some((e) => equal(e, v))) out.push({ path, message: `should be one of ${schema.enum.map((e) => JSON.stringify(e)).join(', ')}` });
  if (typeof v === 'string') {
    if (schema.minLength != null && [...v].length < schema.minLength) out.push({ path, message: `should have at least ${schema.minLength} character${schema.minLength === 1 ? '' : 's'}` });
    if (schema.maxLength != null && [...v].length > schema.maxLength) out.push({ path, message: `should have at most ${schema.maxLength} characters` });
    if (schema.pattern && !new RegExp(schema.pattern, 'u').test(v)) out.push({ path, message: `should match ${schema.pattern}` });
  }
  if (typeof v === 'number') {
    if (schema.minimum != null && v < schema.minimum) out.push({ path, message: `should be at least ${schema.minimum}` });
    if (schema.maximum != null && v > schema.maximum) out.push({ path, message: `should be at most ${schema.maximum}` });
    if (schema.exclusiveMinimum != null && v <= schema.exclusiveMinimum) out.push({ path, message: `should be more than ${schema.exclusiveMinimum}` });
    if (schema.exclusiveMaximum != null && v >= schema.exclusiveMaximum) out.push({ path, message: `should be less than ${schema.exclusiveMaximum}` });
  }
  if (Array.isArray(v)) {
    if (schema.minItems != null && v.length < schema.minItems) out.push({ path, message: `should have at least ${schema.minItems} item${schema.minItems === 1 ? '' : 's'}` });
    if (schema.maxItems != null && v.length > schema.maxItems) out.push({ path, message: `should have at most ${schema.maxItems} items` });
    const pre = schema.prefixItems || [];
    pre.forEach((s, i) => { if (i < v.length) check(root, s, v[i], ptr(path, i), out); });
    if (schema.items != null) for (let i = pre.length; i < v.length; i++) check(root, schema.items, v[i], ptr(path, i), out);
  }
  if (typeOf(v) === 'object') {
    for (const k of schema.required || []) if (!Object.hasOwn(v, k)) out.push({ path, message: `needs "${k}"` });
    const props = schema.properties || {}, pats = Object.entries(schema.patternProperties || {}).map(([p, s]) => [new RegExp(p, 'u'), s]);
    for (const [k, x] of Object.entries(v)) {
      if (schema.propertyNames) check(root, schema.propertyNames, k, ptr(path, k), out);
      let known = false;
      if (Object.hasOwn(props, k)) { known = true; check(root, props[k], x, ptr(path, k), out); }
      for (const [re, s] of pats) if (re.test(k)) { known = true; check(root, s, x, ptr(path, k), out); }
      if (!known && schema.additionalProperties != null) {
        if (schema.additionalProperties === false) out.push({ path: ptr(path, k), message: 'is not a known field here' });
        else check(root, schema.additionalProperties, x, ptr(path, k), out);
      }
    }
  }
  for (const s of schema.allOf || []) check(root, s, v, path, out);
  const passes = (s) => { const o = []; check(root, s, v, path, o); return o.length === 0; };
  if (schema.anyOf && !schema.anyOf.some(passes)) {
    // say what the closest alternative wanted, not "none matched"
    const tries = schema.anyOf.map((s) => { const o = []; check(root, s, v, path, o); return o; }).sort((a, b) => a.length - b.length);
    out.push(...(tries[0].length ? tries[0] : [{ path, message: 'matches none of the allowed shapes' }]));
  }
  if (schema.oneOf) {
    const n = schema.oneOf.filter(passes).length;
    if (n !== 1) out.push({ path, message: n ? 'matches more than one of the allowed shapes' : 'matches none of the allowed shapes' });
  }
  if (schema.not && passes(schema.not)) out.push({ path, message: 'has a shape that is not allowed here' });
  if (schema.if) {
    if (passes(schema.if)) { if (schema.then) check(root, schema.then, v, path, out); }
    else if (schema.else) check(root, schema.else, v, path, out);
  }
}

export function validate(schema, value) {
  const out = [];
  check(schema, schema, value, '', out);
  // the same message on the same path can come from two branches: say it once
  const seen = new Set();
  return out.filter((e) => { const k = e.path + '\u0000' + e.message; if (seen.has(k)) return false; seen.add(k); return true; });
}
