// 3D files no browser reads, made into a .glb: FBX (with its bones and its animations), STL and PLY. The result goes the same way
// as any .glb. No browser API beyond DecompressionStream, so the tests run it in Node.
export const MESH = ['fbx', 'stl', 'ply'];
const dv = (b) => new DataView(b.buffer, b.byteOffset, b.byteLength), latin = (b) => new TextDecoder('latin1').decode(b);
const D2R = Math.PI / 180;

/* ---------- 4x4 matrices, one column after the other, as in glTF ---------- */
const ONE = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
const mul = (a, b) => { const o = new Array(16); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3]; return o; };
const move = ([x, y, z]) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1], size3 = ([x, y, z]) => [x, 0, 0, 0, 0, y, 0, 0, 0, 0, z, 0, 0, 0, 0, 1];
const turn = (axis, deg) => { const c = Math.cos(deg * D2R), s = Math.sin(deg * D2R); return axis === 0 ? [1, 0, 0, 0, 0, c, s, 0, 0, -s, c, 0, 0, 0, 0, 1] : axis === 1 ? [c, 0, -s, 0, 0, 1, 0, 0, s, 0, c, 0, 0, 0, 0, 1] : [c, s, 0, 0, -s, c, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]; };
const ORDER = [[0, 1, 2], [0, 2, 1], [1, 2, 0], [1, 0, 2], [2, 0, 1], [2, 1, 0]]; // the axis turned first comes first
const euler = (v, order = 0) => { const [a, b, c] = ORDER[order] || ORDER[0]; return mul(turn(c, v[c]), mul(turn(b, v[b]), turn(a, v[a]))); };
const flip = (m) => [m[0], m[4], m[8], 0, m[1], m[5], m[9], 0, m[2], m[6], m[10], 0, 0, 0, 0, 1]; // the way back, for a turn
const minus = (v) => v.map((x) => -x);
const at = (m, x, y, z) => [m[0] * x + m[4] * y + m[8] * z + m[12], m[1] * x + m[5] * y + m[9] * z + m[13], m[2] * x + m[6] * y + m[10] * z + m[14]];
const isOne = (m) => m.every((x, i) => Math.abs(x - ONE[i]) < 1e-9);
const det3 = (m) => m[0] * (m[5] * m[10] - m[6] * m[9]) - m[4] * (m[1] * m[10] - m[2] * m[9]) + m[8] * (m[1] * m[6] - m[2] * m[5]);
/** For normals: how directions across a surface move. */
const cof = (m) => [m[5] * m[10] - m[6] * m[9], m[6] * m[8] - m[4] * m[10], m[4] * m[9] - m[5] * m[8], 0, m[2] * m[9] - m[1] * m[10], m[0] * m[10] - m[2] * m[8], m[1] * m[8] - m[0] * m[9], 0, m[1] * m[6] - m[2] * m[5], m[2] * m[4] - m[0] * m[6], m[0] * m[5] - m[1] * m[4], 0, 0, 0, 0, 1];
function parts(m) { // where, turned how, how large
  const s = [0, 1, 2].map((c) => Math.hypot(m[c * 4], m[c * 4 + 1], m[c * 4 + 2]) || 1e-9); if (det3(m) < 0) s[0] = -s[0];
  const r = (row, c) => m[c * 4 + row] / s[c], t = r(0, 0) + r(1, 1) + r(2, 2); let q;
  if (t > 0) { const k = Math.sqrt(t + 1) * 2; q = [(r(2, 1) - r(1, 2)) / k, (r(0, 2) - r(2, 0)) / k, (r(1, 0) - r(0, 1)) / k, k / 4]; }
  else if (r(0, 0) > r(1, 1) && r(0, 0) > r(2, 2)) { const k = Math.sqrt(1 + r(0, 0) - r(1, 1) - r(2, 2)) * 2; q = [k / 4, (r(0, 1) + r(1, 0)) / k, (r(0, 2) + r(2, 0)) / k, (r(2, 1) - r(1, 2)) / k]; }
  else if (r(1, 1) > r(2, 2)) { const k = Math.sqrt(1 + r(1, 1) - r(0, 0) - r(2, 2)) * 2; q = [(r(0, 1) + r(1, 0)) / k, k / 4, (r(1, 2) + r(2, 1)) / k, (r(0, 2) - r(2, 0)) / k]; }
  else { const k = Math.sqrt(1 + r(2, 2) - r(0, 0) - r(1, 1)) * 2; q = [(r(0, 2) + r(2, 0)) / k, (r(1, 2) + r(2, 1)) / k, k / 4, (r(1, 0) - r(0, 1)) / k]; }
  return { translation: [m[12], m[13], m[14]], rotation: q, scale: s };
}

/* ---------- writing the .glb ---------- */
function writer() {
  const j = { asset: { version: '2.0' }, accessors: [], bufferViews: [], meshes: [], materials: [], nodes: [], scenes: [{ nodes: [0] }], scene: 0 }, chunks = []; let len = 0;
  const bytes = (b) => { while (len % 4) { chunks.push(new Uint8Array(1)); len++; } j.bufferViews.push({ buffer: 0, byteOffset: len, byteLength: b.length }); chunks.push(b); len += b.length; return j.bufferViews.length - 1; };
  const acc = (a, type, componentType = 5126) => { const n = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 }[type]; j.accessors.push({ bufferView: bytes(new Uint8Array(a.buffer, a.byteOffset, a.byteLength)), componentType, count: a.length / n, type }); return j.accessors.length - 1; };
  const done = () => {
    while (len % 4) { chunks.push(new Uint8Array(1)); len++; }
    for (const k of ['materials', 'meshes']) if (!j[k].length) delete j[k];
    j.buffers = [{ byteLength: len }]; let head = new TextEncoder().encode(JSON.stringify(j)); const pad = new Uint8Array(Math.ceil(head.length / 4) * 4).fill(32); pad.set(head); head = pad;
    const out = new Uint8Array(28 + head.length + len), d = dv(out); [0x46546c67, 2, out.length, head.length, 0x4e4f534a].forEach((x, i) => d.setUint32(i * 4, x, true)); out.set(head, 20);
    d.setUint32(20 + head.length, len, true); d.setUint32(24 + head.length, 0x004e4942, true); let o = 28 + head.length; for (const c of chunks) { out.set(c, o); o += c.length; } return out;
  };
  return { j, bytes, acc, done };
}

/* ---------- STL: loose triangles, nothing else ---------- */
function readStl(b) {
  const w = writer(), d = dv(b), n = b.length >= 84 ? d.getUint32(80, true) : 0; let p;
  if (n && b.length >= 84 + n * 50 && !(/^\s*solid/.test(latin(b.subarray(0, 80))) && /facet\s+normal/.test(latin(b.subarray(0, 600))))) { p = new Float32Array(n * 9); for (let i = 0; i < n; i++) for (let k = 0; k < 9; k++) p[i * 9 + k] = d.getFloat32(96 + i * 50 + k * 4, true); }
  else { const l = []; for (const m of latin(b).matchAll(/vertex\s+(\S+)\s+(\S+)\s+(\S+)/g)) l.push(+m[1], +m[2], +m[3]); p = new Float32Array(l.slice(0, l.length - (l.length % 9))); }
  if (!p.length || p.some((x) => !Number.isFinite(x))) throw new Error('it has no surfaces in it, or it is cut short');
  // one corner for each place, so the file stays small; the page works out the shading
  const seen = new Map(), idx = new Uint32Array(p.length / 3), out = [];
  for (let i = 0; i < idx.length; i++) { const k = `${p[i * 3]},${p[i * 3 + 1]},${p[i * 3 + 2]}`; let at = seen.get(k); if (at == null) { seen.set(k, at = out.length / 3); out.push(p[i * 3], p[i * 3 + 1], p[i * 3 + 2]); } idx[i] = at; }
  // made for printers, where up is Z
  w.j.nodes.push({ mesh: 0, rotation: [-Math.SQRT1_2, 0, 0, Math.SQRT1_2] }); w.j.meshes.push({ primitives: [{ attributes: { POSITION: w.acc(new Float32Array(out), 'VEC3') }, indices: w.acc(idx, 'SCALAR', 5125) }] });
  return { glb: w.done(), notes: [] };
}

/* ---------- PLY: scans and painted meshes ---------- */
const PT = { char: ['getInt8', 1], int8: ['getInt8', 1], uchar: ['getUint8', 1], uint8: ['getUint8', 1], short: ['getInt16', 2], int16: ['getInt16', 2], ushort: ['getUint16', 2], uint16: ['getUint16', 2], int: ['getInt32', 4], int32: ['getInt32', 4], uint: ['getUint32', 4], uint32: ['getUint32', 4], float: ['getFloat32', 4], float32: ['getFloat32', 4], double: ['getFloat64', 8], float64: ['getFloat64', 8] };
function readPly(b) {
  const top = latin(b.subarray(0, 20000)), end = /end_header\r?\n/.exec(top); if (!/^ply\s/.test(top) || !end) throw new Error('it has no PLY header');
  const els = [], text = /format\s+ascii/.test(top), le = !/binary_big_endian/.test(top); let o = end.index + end[0].length;
  for (const l of top.slice(0, end.index).split(/\r?\n/)) { const x = l.trim().split(/\s+/); if (x[0] === 'element') els.push({ name: x[1], n: +x[2], props: [] }); else if (x[0] === 'property') els.at(-1)?.props.push(x[1] === 'list' ? { list: x[2], type: x[3], name: x[4] } : { type: x[1], name: x[2] }); }
  if (els.some((e) => e.props.some((p) => !PT[p.type] || (p.list && !PT[p.list])))) throw new Error('its header names a kind of number that is not known');
  const d = dv(b), words = text ? latin(b.subarray(o)).split(/\s+/).filter(Boolean) : null; let wi = 0;
  const num = words ? () => { if (wi >= words.length) throw new Error('it is cut short'); return +words[wi++]; } : (t) => { const [f, s] = PT[t]; if (o + s > b.length) throw new Error('it is cut short'); const v = d[f](o, le); o += s; return v; };
  const pos = [], nrm = [], col = [], uv = [], idx = [];
  for (const e of els) {
    const names = e.props.map((p) => p.name), has = (...l) => l.every((x) => names.includes(x)), N = has('nx', 'ny', 'nz'), C = has('red', 'green', 'blue'), S = has('s', 't') ? ['s', 't'] : has('u', 'v') ? ['u', 'v'] : has('texture_u', 'texture_v') ? ['texture_u', 'texture_v'] : null, byte = PT[e.props.find((p) => p.name === 'red')?.type]?.[1] === 1;
    for (let i = 0; i < e.n; i++) {
      const r = {}; for (const p of e.props) if (p.list) { const l = new Array(num(p.list)); for (let k = 0; k < l.length; k++) l[k] = num(p.type); r[p.name] = l; } else r[p.name] = num(p.type);
      if (e.name === 'vertex') { pos.push(r.x, r.y, r.z); if (N) nrm.push(r.nx, r.ny, r.nz); if (C) for (const k of ['red', 'green', 'blue']) { const v = byte ? r[k] / 255 : r[k]; col.push(v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4); } if (S) uv.push(r[S[0]], 1 - r[S[1]]); }
      else if (e.name === 'face') { const l = r.vertex_indices || r.vertex_index || []; for (let k = 2; k < l.length; k++) idx.push(l[0], l[k - 1], l[k]); }
    }
  }
  if (!idx.length) throw new Error(pos.length ? 'it holds loose points and no surfaces' : 'it has no surfaces in it');
  if (idx.some((i) => !(i >= 0 && i < pos.length / 3))) throw new Error('its surfaces name corners that are not there');
  const w = writer(); w.j.nodes.push({ mesh: 0 });
  w.j.meshes.push({ primitives: [{ attributes: { POSITION: w.acc(new Float32Array(pos), 'VEC3'), ...(nrm.length ? { NORMAL: w.acc(new Float32Array(nrm), 'VEC3') } : {}), ...(col.length ? { COLOR_0: w.acc(new Float32Array(col), 'VEC3') } : {}), ...(uv.length ? { TEXCOORD_0: w.acc(new Float32Array(uv), 'VEC2') } : {}) }, indices: w.acc(new Uint32Array(idx), 'SCALAR', 5125) }] });
  return { glb: w.done(), notes: [] };
}

/* ---------- FBX: a tree of named records, as bytes or as text ---------- */
const inflate = async (b) => new Uint8Array(await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('deflate'))).arrayBuffer());
const ARR = { f: Float32Array, d: Float64Array, i: Int32Array, l: BigInt64Array, b: Uint8Array };
function fbxBytes(b) {
  const d = dv(b), v = d.getUint32(23, true), big = v >= 7500, H = big ? 25 : 13, long = (o) => (big ? Number(d.getBigUint64(o, true)) : d.getUint32(o, true)), step = big ? 8 : 4;
  const node = (o) => {
    const end = long(o), n = long(o + step), nl = b[o + H - 1], name = latin(b.subarray(o + H, o + H + nl)); if (!end) return null; if (end > b.length || end <= o) throw new Error('it is cut short');
    const props = [], kids = []; let p = o + H + nl;
    for (let i = 0; i < n; i++) {
      const t = String.fromCharCode(b[p++]);
      if (t === 'Y') { props.push(d.getInt16(p, true)); p += 2; } else if (t === 'C' || t === 'B') props.push(b[p++] & 1); else if (t === 'I') { props.push(d.getInt32(p, true)); p += 4; } else if (t === 'F') { props.push(d.getFloat32(p, true)); p += 4; } else if (t === 'D') { props.push(d.getFloat64(p, true)); p += 8; } else if (t === 'L') { props.push(Number(d.getBigInt64(p, true))); p += 8; }
      else if (t === 'S' || t === 'R') { const l = d.getUint32(p, true), x = b.subarray(p + 4, p + 4 + l); props.push(t === 'R' ? x : new TextDecoder().decode(x)); p += 4 + l; }
      else if (ARR[t]) { const count = d.getUint32(p, true), enc = d.getUint32(p + 4, true), l = d.getUint32(p + 8, true); props.push({ t, count, enc, raw: b.subarray(p + 12, p + 12 + l) }); p += 12 + l; } else throw new Error('it holds something unknown');
    }
    while (p < end - H + 1 && p < end) { const k = node(p); if (!k) break; kids.push(k); p = k.end; }
    return { name, props, kids, end };
  };
  const kids = []; for (let o = 27; o + H < b.length;) { const k = node(o); if (!k) break; kids.push(k); o = k.end; }
  return { v, kids };
}
function fbxText(s) {
  const re = /;[^\n]*|"([^"]*)"|([A-Za-z_][\w|]*):|([{}])|\*(\d+)|([-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?)|([A-Za-z]\w*)/y, skip = /[\s,]*/y; let i = 0;
  const next = () => { for (;;) { skip.lastIndex = i; skip.exec(s); i = skip.lastIndex; if (i >= s.length) return null; re.lastIndex = i; const m = re.exec(s); if (!m) { i++; continue; } i = re.lastIndex; if (m[0][0] === ';') continue; return m; } };
  const top = { name: '', props: [], kids: [] }, stack = [top]; let cur = null;
  for (let m; (m = next());) {
    if (m[2] !== undefined) { cur = { name: m[2], props: [], kids: [] }; stack.at(-1).kids.push(cur); }
    else if (m[3] === '{') { stack.push(cur || top); cur = null; } else if (m[3] === '}') { if (stack.length > 1) stack.pop(); cur = null; }
    else if (cur) { if (m[1] !== undefined) cur.props.push(m[1].replace(/&quot;/g, '"')); else if (m[5] !== undefined) cur.props.push(+m[5]); else if (m[6]) cur.props.push(m[6]); }
  }
  const kid = (n, k) => n?.kids.find((x) => x.name === k);
  return { v: kid(kid(top, 'FBXHeaderExtension'), 'FBXVersion')?.props[0] || 0, kids: top.kids };
}
const kid = (n, k) => n?.kids.find((x) => x.name === k);
/** The numbers of a record: a packed list, a written list ("a: 1,2,3") or its plain values. */
async function nums(n) {
  if (!n) return null; const p = n.props[0];
  if (p && typeof p === 'object' && p.raw && p.t) { const raw = p.enc ? await inflate(p.raw) : p.raw, A = ARR[p.t], a = new A(raw.slice(0, p.count * A.BYTES_PER_ELEMENT).buffer); return p.t === 'l' ? Array.from(a, Number) : a; }
  return kid(n, 'a')?.props || n.props;
}
const P70 = (n) => { const o = {}; for (const p of kid(n, 'Properties70')?.kids || []) o[p.props[0]] = p.props.slice(4); return o; };
const v3 = (p, k, d = [0, 0, 0]) => (p[k]?.length >= 3 ? p[k].slice(0, 3).map(Number) : d);

/* Corners of a flat shape as triangles. Four corners are cut where the cut is shortest, more are cut ear by ear. */
function cut(c, P) {
  const n = c.length, p = (i) => [P[c[i] * 3], P[c[i] * 3 + 1], P[c[i] * 3 + 2]], far = (a, b) => { const x = p(a), y = p(b); return Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]); };
  if (n === 3) return [0, 1, 2]; if (n === 4) return far(0, 2) <= far(1, 3) ? [0, 1, 2, 0, 2, 3] : [0, 1, 3, 1, 2, 3];
  const N = [0, 0, 0]; for (let i = 0; i < n; i++) { const a = p(i), b = p((i + 1) % n); N[0] += (a[1] - b[1]) * (a[2] + b[2]); N[1] += (a[2] - b[2]) * (a[0] + b[0]); N[2] += (a[0] - b[0]) * (a[1] + b[1]); }
  const big = N.map(Math.abs).indexOf(Math.max(...N.map(Math.abs))), u = (big + 1) % 3, v = (big + 2) % 3, sg = Math.sign(N[big]) || 1, q = Array.from({ length: n }, (_, i) => { const x = p(i); return [x[u] * sg, x[v]]; });
  const side = (a, b, d) => (q[b][0] - q[a][0]) * (q[d][1] - q[a][1]) - (q[b][1] - q[a][1]) * (q[d][0] - q[a][0]), left = q.map((_, i) => i), out = [];
  while (left.length > 3) {
    let k = left.findIndex((b, i) => { const a = left[(i + left.length - 1) % left.length], d = left[(i + 1) % left.length]; return side(a, b, d) > 0 && !left.some((x) => x !== a && x !== b && x !== d && side(a, b, x) >= 0 && side(b, d, x) >= 0 && side(d, a, x) >= 0); }); if (k < 0) k = 1;
    out.push(left[(k + left.length - 1) % left.length], left[k], left[(k + 1) % left.length]); left.splice(k, 1);
  }
  return [...out, ...left];
}

async function readFbx(b, { picture = async () => null } = {}) {
  const bin = latin(b.subarray(0, 20)) === 'Kaydara FBX Binary  ', { v, kids } = bin ? fbxBytes(b) : fbxText(new TextDecoder().decode(b)), root = { kids };
  if (!bin && !v) throw new Error('it is not an FBX file');
  if (v < 7000) throw new Error(`it is an old kind of FBX (${v / 1000}). Export it as FBX 2014 or newer, or as GLB`);
  const notes = new Set(), objs = new Map(), up = new Map(), down = new Map(), add = (m, k, x) => { if (!m.has(k)) m.set(k, []); m.get(k).push(x); };
  for (const n of kid(root, 'Objects')?.kids || []) objs.set(n.props[0], { id: n.props[0], type: n.name, label: String(n.props[1] ?? '').split('\0')[0].replace(/^\w+::/, ''), sub: n.props[2], n, p: P70(n) });
  for (const c of kid(root, 'Connections')?.kids || []) { const [, a, z, prop] = c.props; add(down, z, { o: objs.get(a), prop }); add(up, a, { id: z, o: objs.get(z), prop }); }
  const under = (id, type) => (down.get(id) || []).filter((x) => x.o?.type === type);
  const w = writer(), J = w.j, models = [...objs.values()].filter((o) => o.type === 'Model'), index = new Map(models.map((m, i) => [m.id, i + 1]));

  // the file says which way is up and how long a unit is (in centimeters)
  const G = P70(kid(root, 'GlobalSettings')), g = (k, d) => Number(G[k]?.[0] ?? d), k = g('UnitScaleFactor', 1) / 100, M = new Array(16).fill(0); M[15] = 1;
  M[g('CoordAxis', 0) * 4] = g('CoordAxisSign', 1) * k; M[g('UpAxis', 1) * 4 + 1] = g('UpAxisSign', 1) * k; M[g('FrontAxis', 2) * 4 + 2] = g('FrontAxisSign', 1) * k;
  if (det3(M) < 0) M[g('FrontAxis', 2) * 4 + 2] *= -1;
  J.nodes.push({ matrix: Math.abs(det3(M)) > 0 ? M : ONE, children: [] });

  const local = (p, T = v3(p, 'Lcl Translation'), R = v3(p, 'Lcl Rotation'), S = v3(p, 'Lcl Scaling', [1, 1, 1])) => [
    move(T), move(v3(p, 'RotationOffset')), move(v3(p, 'RotationPivot')), euler(v3(p, 'PreRotation')), euler(R, Number(p.RotationOrder?.[0] || 0)), flip(euler(v3(p, 'PostRotation'))), move(minus(v3(p, 'RotationPivot'))),
    move(v3(p, 'ScalingOffset')), move(v3(p, 'ScalingPivot')), size3(S), move(minus(v3(p, 'ScalingPivot')))].reduce((a, m) => (isOne(m) ? a : mul(a, m)), ONE);
  for (const m of models) J.nodes.push({ name: m.label, ...parts(local(m.p)) });
  for (const m of models) { const dad = (up.get(m.id) || []).find((x) => x.o?.type === 'Model'), n = J.nodes[dad ? index.get(dad.id) : 0]; (n.children ||= []).push(index.get(m.id)); }

  // colors and the picture on them
  const mats = new Map(), texs = new Map();
  const material = async (o) => {
    if (mats.has(o.id)) return mats.get(o.id);
    const t = (down.get(o.id) || []).find((x) => x.o?.type === 'Texture' && /diffuse|base_?color|color_map|albedo/i.test(x.prop || ''))?.o || (down.get(o.id) || []).filter((x) => x.o?.type === 'LayeredTexture').flatMap((x) => under(x.o.id, 'Texture'))[0]?.o; let tex = null;
    if (t) {
      if (!texs.has(t.id)) {
        const vid = under(t.id, 'Video')[0]?.o, name = String(kid(t.n, 'RelativeFilename')?.props[0] || kid(t.n, 'FileName')?.props[0] || (vid && kid(vid.n, 'RelativeFilename')?.props[0]) || t.label).replace(/^.*[\\/]/, ''), c = vid && kid(vid.n, 'Content')?.props[0];
        const inside = c instanceof Uint8Array && c.length > 8 ? c : typeof c === 'string' && c.length > 16 ? Uint8Array.from(atob(c), (x) => x.charCodeAt(0)) : null, img = await picture(name, inside);
        if (img) { (J.images ||= []).push({ name, bufferView: w.bytes(img), mimeType: img[0] === 0x89 ? 'image/png' : img[0] === 0xff ? 'image/jpeg' : 'image/webp' }); (J.textures ||= []).push({ source: J.images.length - 1 }); texs.set(t.id, J.textures.length - 1); }
        else { notes.add(`its picture ${name} (drop it together with the model)`); texs.set(t.id, null); }
      }
      tex = texs.get(t.id);
    }
    const f = Number(o.p.DiffuseFactor?.[0] ?? 1), col = ['DiffuseColor', 'Diffuse', 'Maya|baseColor', 'Maya|base_color', '3dsMax|Parameters|base_color', '3dsMax|Parameters|basecolor'].map((x) => o.p[x]).find((x) => x?.length >= 3), c = (col ? col.slice(0, 3).map((x) => Math.min(1, Math.max(0, x * f))) : [0.8, 0.8, 0.8]), a = Number(o.p.Opacity?.[0] ?? 1);
    J.materials.push({ name: o.label, pbrMetallicRoughness: { baseColorFactor: [...(tex != null ? [1, 1, 1] : c), a > 0 ? a : 1], ...(tex != null ? { baseColorTexture: { index: tex } } : {}) }, ...(a > 0 && a < 1 ? { alphaMode: 'BLEND' } : {}) }); mats.set(o.id, J.materials.length - 1); return J.materials.length - 1;
  };

  // a value for each corner, each place or each surface, straight or through a list of numbers
  const layer = async (geo, name, value, list, width) => {
    const l = kid(geo, name), a = await nums(kid(l, value)); if (!a?.length) return null;
    const how = kid(l, 'MappingInformationType')?.props[0], ix = /^Index/.test(kid(l, 'ReferenceInformationType')?.props[0] || '') ? await nums(kid(l, list)) : null, which = /^ByVert/.test(how) ? 1 : how === 'ByPolygon' ? 2 : how === 'AllSame' ? 3 : 0;
    return (corner, vert, poly) => { const i = which === 1 ? vert : which === 2 ? poly : which === 3 ? 0 : corner, j = ix ? ix[i] : i; return j >= 0 && (j + 1) * width <= a.length ? [a, j * width] : null; };
  };
  for (const m of models) {
    const geo = under(m.id, 'Geometry').find((x) => x.o.sub === 'Mesh')?.o; if (!geo) continue;
    const P = await nums(kid(geo.n, 'Vertices')), I = await nums(kid(geo.n, 'PolygonVertexIndex')); if (!P?.length || !I?.length) continue;
    const N = await layer(geo.n, 'LayerElementNormal', 'Normals', 'NormalsIndex', 3), U = await layer(geo.n, 'LayerElementUV', 'UV', 'UVIndex', 2), C = await layer(geo.n, 'LayerElementColor', 'Colors', 'ColorIndex', 4);
    const lm = kid(geo.n, 'LayerElementMaterial'), mi = await nums(kid(lm, 'Materials')), each = kid(lm, 'MappingInformationType')?.props[0] === 'ByPolygon', own = under(m.id, 'Material');
    // the shape's own offset, which its children don't follow
    const S = mul(move(v3(m.p, 'GeometricTranslation')), mul(euler(v3(m.p, 'GeometricRotation')), size3(v3(m.p, 'GeometricScaling', [1, 1, 1])))), plain = isOne(S), SN = cof(S), over = det3(S) < 0;
    // which bones pull each place, and how much
    const skin = under(geo.id, 'Deformer').find((x) => x.o.sub === 'Skin')?.o, cl = [], pull = skin ? Array.from({ length: P.length / 3 }, () => []) : null;
    if (under(geo.id, 'Deformer').some((x) => x.o.sub === 'BlendShape')) notes.add('its face shapes (blend shapes)');
    for (const { o } of skin ? under(skin.id, 'Deformer') : []) {
      const bone = under(o.id, 'Model')[0]?.o, ix = await nums(kid(o.n, 'Indexes')), wt = await nums(kid(o.n, 'Weights')), T = await nums(kid(o.n, 'Transform')); if (!bone || !T || T.length < 16) continue;
      const at = cl.push({ node: index.get(bone.id), T: Array.from(T).slice(0, 16) }) - 1; for (let i = 0; i < (ix?.length || 0); i++) if (wt[i] > 0) pull[ix[i]]?.push([at, wt[i]]);
    }
    const groups = new Map(), seen = new Map(), pos = [], nrm = [], uv = [], col = [], jn = [], wt = []; let start = 0, poly = 0;
    for (let e = 0; e < I.length; e++) {
      if (I[e] >= 0) continue; const c = []; for (let i = start; i <= e; i++) c.push(i === e ? ~I[i] : I[i]);
      if (c.length > 2 && c.every((x) => x * 3 + 2 < P.length)) {
        const gi = (each ? mi?.[poly] : mi?.[0]) ?? 0; if (!groups.has(gi)) groups.set(gi, []); const out = groups.get(gi);
        const id = c.map((vert, i) => {
          const corner = start + i, n = N?.(corner, vert, poly), u = U?.(corner, vert, poly), h = C?.(corner, vert, poly), nn = n ? [n[0][n[1]], n[0][n[1] + 1], n[0][n[1] + 2]] : null, uu = u ? [u[0][u[1]], u[0][u[1] + 1]] : null, hh = h ? [0, 1, 2, 3].map((x) => h[0][h[1] + x]) : null;
          const key = `${vert}|${nn ? nn.map((x) => x.toFixed(4)) : ''}|${uu ? uu.map((x) => x.toFixed(6)) : ''}|${hh || ''}`; let at1 = seen.get(key);
          if (at1 == null) {
            seen.set(key, at1 = pos.length / 3); pos.push(...(plain ? [P[vert * 3], P[vert * 3 + 1], P[vert * 3 + 2]] : at(S, P[vert * 3], P[vert * 3 + 1], P[vert * 3 + 2])));
            if (N) { const q = nn || [0, 1, 0], r = plain ? q : at(SN, ...q), l = Math.hypot(...r) || 1; nrm.push(r[0] / l, r[1] / l, r[2] / l); } if (U) uv.push(uu ? uu[0] : 0, uu ? 1 - uu[1] : 0); if (C) col.push(...(hh || [1, 1, 1, 1]));
            if (cl.length) { const l = pull[vert].sort((x, y) => y[1] - x[1]).slice(0, 4), all = l.reduce((x, y) => x + y[1], 0) || 1; for (let x = 0; x < 4; x++) { jn.push(l[x]?.[0] || 0); wt.push(l[x] ? l[x][1] / all : l.length ? 0 : x ? 0 : 1); } }
          }
          return at1;
        });
        const t = cut(c, P); for (let i = 0; i < t.length; i += 3) out.push(id[t[i]], id[t[i + (over ? 2 : 1)]], id[t[i + (over ? 1 : 2)]]);
      }
      start = e + 1; poly++;
    }
    if (!pos.length) continue;
    const A = { POSITION: w.acc(new Float32Array(pos), 'VEC3'), ...(N ? { NORMAL: w.acc(new Float32Array(nrm), 'VEC3') } : {}), ...(U ? { TEXCOORD_0: w.acc(new Float32Array(uv), 'VEC2') } : {}), ...(C && col.some((x, i) => i % 4 < 3 && x !== col[0]) ? { COLOR_0: w.acc(new Float32Array(col), 'VEC4') } : {}), ...(cl.length ? { JOINTS_0: w.acc(new Uint16Array(jn), 'VEC4', 5123), WEIGHTS_0: w.acc(new Float32Array(wt), 'VEC4') } : {}) }, prims = [];
    for (const [gi, l] of groups) prims.push({ attributes: A, indices: w.acc(new Uint32Array(l), 'SCALAR', 5125), ...(own[gi] || own[0] ? { material: await material((own[gi] || own[0]).o) } : {}) });
    J.meshes.push({ name: m.label, primitives: prims }); const node = J.nodes[index.get(m.id)]; node.mesh = J.meshes.length - 1;
    if (cl.length) { (J.skins ||= []).push({ joints: cl.map((x) => x.node), inverseBindMatrices: w.acc(new Float32Array(cl.flatMap((x) => x.T)), 'MAT4') }); node.skin = J.skins.length - 1; }
  }
  if (!J.meshes.length) throw new Error(models.length ? 'it has bones or cameras but no surfaces. Export the character together with its animation' : 'it has no surfaces in it');

  // movement: every bone's place, turn and size, 30 times a second at most
  const TICK = 46186158000, value = (c, t) => {
    const { T, V, F, D } = c; if (t <= T[0]) return V[0]; const last = T.length - 1; if (t >= T[last]) return V[last]; let lo = 0, hi = last; while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (T[mid] <= t) lo = mid; else hi = mid; }
    const d = T[hi] - T[lo], u = (t - T[lo]) / d, f = F(lo); if (f & 2) return V[lo]; if (!(f & 8)) return V[lo] + (V[hi] - V[lo]) * u;
    const [m0, m1] = D(lo), uu = u * u, u3 = uu * u; return (2 * u3 - 3 * uu + 1) * V[lo] + (u3 - 2 * uu + u) * m0 * d + (3 * uu - 2 * u3) * V[hi] + (u3 - uu) * m1 * d; // with the slopes its maker drew
  };
  for (const st of [...objs.values()].filter((o) => o.type === 'AnimationStack')) {
    const on = new Map(); let from = Infinity, to = -Infinity, step = Infinity;
    for (const ly of under(st.id, 'AnimationLayer')) for (const { o: cn } of under(ly.o.id, 'AnimationCurveNode')) {
      const target = (up.get(cn.id) || []).find((x) => x.o?.type === 'Model' && /^Lcl /.test(x.prop || '')); if (!target) continue;
      const cv = [0, 1, 2].map((i) => ({ rest: Number(cn.p[`d|${'XYZ'[i]}`]?.[0] ?? NaN) }));
      for (const { o: c, prop } of under(cn.id, 'AnimationCurve')) {
        const i = 'XYZ'.indexOf(String(prop).slice(-1)); if (i < 0) continue; const T = Array.from(await nums(kid(c.n, 'KeyTime')) || [], (x) => Number(x) / TICK), V = await nums(kid(c.n, 'KeyValueFloat')) || []; if (!T.length || V.length < T.length) continue;
        const fl = await nums(kid(c.n, 'KeyAttrFlags')) || [4], da = await nums(kid(c.n, 'KeyAttrDataFloat')) || [], rc = await nums(kid(c.n, 'KeyAttrRefCount')) || [T.length], of = []; Array.from(rc).forEach((n, x) => { for (let q = 0; q < n && of.length < T.length; q++) of.push(x); });
        cv[i] = { T, V, F: (x) => fl[of[x] ?? 0] ?? 4, D: (x) => [da[(of[x] ?? 0) * 4] || 0, da[(of[x] ?? 0) * 4 + 1] || 0] }; from = Math.min(from, T[0]); to = Math.max(to, T.at(-1)); for (let x = 1; x < T.length; x++) step = Math.min(step, T[x] - T[x - 1]);
      }
      if (!on.has(target.o)) on.set(target.o, {}); const slot = on.get(target.o); slot[target.prop] ||= cv;
    }
    if (!(to > from)) continue;
    const n = Math.min(1800, Math.max(2, Math.round((to - from) / Math.max(1 / 30, Math.min(step, 1 / 12))) + 1)), times = Float32Array.from({ length: n }, (_, i) => ((to - from) * i) / (n - 1)), an = { name: st.label, channels: [], samplers: [] }; let input = null;
    for (const [o, s] of on) {
      const D = { 'Lcl Translation': v3(o.p, 'Lcl Translation'), 'Lcl Rotation': v3(o.p, 'Lcl Rotation'), 'Lcl Scaling': v3(o.p, 'Lcl Scaling', [1, 1, 1]) }, val = (what, t) => D[what].map((d, i) => { const c = s[what]?.[i]; return c?.T ? value(c, t) : c && Number.isFinite(c.rest) ? c.rest : d; });
      const out = { translation: new Float32Array(n * 3), rotation: new Float32Array(n * 4), scale: new Float32Array(n * 3) };
      times.forEach((t, i) => { const x = parts(local(o.p, val('Lcl Translation', t + from), val('Lcl Rotation', t + from), val('Lcl Scaling', t + from))); if (i) { const q = out.rotation, y = (i - 1) * 4; if (q[y] * x.rotation[0] + q[y + 1] * x.rotation[1] + q[y + 2] * x.rotation[2] + q[y + 3] * x.rotation[3] < 0) x.rotation = minus(x.rotation); } for (const key in out) out[key].set(x[key], i * x[key].length); });
      const rest = J.nodes[index.get(o.id)];
      for (const key in out) { const a = out[key], l = rest[key].length, same = rest[key].map((x) => Math.abs(x)).reduce((x, y) => Math.max(x, y), 0) * 1e-5 + 1e-6; if (a.every((x, i) => Math.abs(x - a[i % l]) <= same)) { rest[key] = Array.from(a.subarray(0, l)); continue; } input ??= w.acc(times, 'SCALAR'); an.samplers.push({ input, output: w.acc(a, l === 4 ? 'VEC4' : 'VEC3') }); an.channels.push({ sampler: an.samplers.length - 1, target: { node: index.get(o.id), path: key } }); }
    }
    if (an.channels.length) (J.animations ||= []).push(an);
  }
  return { glb: w.done(), notes: [...notes] };
}

/** A model file as { glb, notes }. picture(name, bytes) gives a PNG, JPEG or WebP picture for a name, from the bytes in the file when it has them. */
export async function readMesh(bytes, ext, opts) { return ext === 'stl' ? readStl(bytes) : ext === 'ply' ? readPly(bytes) : readFbx(bytes, opts); }

/** What a small .glb looks like, for its card: { tris: [[a, b, c, material, [u, v]]], materials, images } with every corner where it stands. */
export function faces(glb, most = 200000) {
  const d = dv(glb), jl = d.getUint32(12, true), j = JSON.parse(new TextDecoder().decode(glb.subarray(20, 20 + jl))), bin = glb.subarray(28 + jl), T = { 5120: [Int8Array, 127], 5121: [Uint8Array, 255], 5122: [Int16Array, 32767], 5123: [Uint16Array, 65535], 5125: [Uint32Array, 1], 5126: [Float32Array, 1] }, N = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };
  const list = (i) => { if (i == null) return null; const a = j.accessors[i], o = j.bufferViews[a.bufferView].byteOffset || 0, [A, top] = T[a.componentType], n = a.count * N[a.type], x = new A(bin.slice(o, o + n * A.BYTES_PER_ELEMENT).buffer); return a.normalized ? Float32Array.from(x, (v) => v / top) : x; };
  const spin = ([x, y, z, w]) => [1 - 2 * (y * y + z * z), 2 * (x * y + z * w), 2 * (x * z - y * w), 0, 2 * (x * y - z * w), 1 - 2 * (x * x + z * z), 2 * (y * z + x * w), 0, 2 * (x * z + y * w), 2 * (y * z - x * w), 1 - 2 * (x * x + y * y), 0, 0, 0, 0, 1];
  const W = [], walk = (i, m, deep = 0) => { const n = j.nodes[i]; if (!n || deep > 200) return; W[i] = mul(m, n.matrix || mul(move(n.translation || [0, 0, 0]), mul(spin(n.rotation || [0, 0, 0, 1]), size3(n.scale || [1, 1, 1])))); for (const c of n.children || []) walk(c, W[i], deep + 1); };
  for (const r of j.scenes?.[j.scene || 0]?.nodes || j.nodes.map((_, i) => i).filter((i) => !j.nodes.some((n) => n.children?.includes(i)))) walk(r, ONE);
  const tris = [];
  for (const [i, n] of j.nodes.entries()) {
    if (n.mesh == null || !W[i]) continue; const s = n.skin != null && j.skins[n.skin], back = s && list(s.inverseBindMatrices), B = s && s.joints.map((k, x) => mul(W[k] || ONE, back ? Array.from(back.subarray(x * 16, x * 16 + 16)) : ONE));
    for (const p of j.meshes[n.mesh].primitives) {
      const v = list(p.attributes.POSITION), jn = s && list(p.attributes.JOINTS_0), wt = s && list(p.attributes.WEIGHTS_0), uv = list(p.attributes.TEXCOORD_0), idx = list(p.indices) || Uint32Array.from({ length: v.length / 3 }, (_, x) => x); if (tris.length + idx.length / 3 > most) return null;
      const spot = new Array(v.length / 3), at1 = (k) => (spot[k] ||= (() => { if (!jn || !wt) return at(W[i], v[k * 3], v[k * 3 + 1], v[k * 3 + 2]); const o = [0, 0, 0]; for (let c = 0; c < 4; c++) if (wt[k * 4 + c]) at(B[jn[k * 4 + c]] || ONE, v[k * 3], v[k * 3 + 1], v[k * 3 + 2]).forEach((x, z) => { o[z] += x * wt[k * 4 + c]; }); return o; })());
      for (let t = 0; t + 2 < idx.length; t += 3) { const [a, b, c] = [idx[t], idx[t + 1], idx[t + 2]]; tris.push([at1(a), at1(b), at1(c), p.material ?? -1, uv ? [(uv[a * 2] + uv[b * 2] + uv[c * 2]) / 3, (uv[a * 2 + 1] + uv[b * 2 + 1] + uv[c * 2 + 1]) / 3] : null]); }
    }
  }
  const pic = (m) => { const t = j.textures?.[m.pbrMetallicRoughness?.baseColorTexture?.index], im = t && j.images?.[t.source]; if (!im) return null; const v = j.bufferViews[im.bufferView]; return { type: im.mimeType, bytes: bin.slice(v.byteOffset || 0, (v.byteOffset || 0) + v.byteLength) }; };
  return { tris, materials: (j.materials || []).map((m) => ({ color: m.pbrMetallicRoughness?.baseColorFactor || [1, 1, 1, 1], picture: pic(m) })) };
}
