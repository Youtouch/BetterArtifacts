// The part of tools/gltf.mjs that touches no files: a model's bytes in, one small .glb for the page out. The page maker
// (maker/) runs it in the browser, so nothing here may import a Node module.

const COMP = { 5120: ['getInt8', 1], 5121: ['getUint8', 1], 5122: ['getInt16', 2], 5123: ['getUint16', 2], 5125: ['getUint32', 4], 5126: ['getFloat32', 4] };
const COUNT = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT2: 4, MAT3: 9, MAT4: 16 };
const KEEP = ['POSITION', 'NORMAL', 'TEXCOORD_0', 'TEXCOORD_1', 'COLOR_0', 'JOINTS_0', 'WEIGHTS_0'];
// What a page can draw although a file says it is required. Anything else required changes the shape of the data.
const FINE = new Set(['KHR_texture_transform', 'KHR_mesh_quantization', 'KHR_materials_unlit', 'KHR_materials_pbrSpecularGlossiness', 'KHR_materials_emissive_strength', 'KHR_lights_punctual', 'EXT_texture_webp']);
const HOW = { KHR_draco_mesh_compression: 'export it without Draco compression', EXT_meshopt_compression: 'export it without meshopt compression', KHR_texture_basisu: 'export its pictures as PNG or JPEG, not KTX2' };

const dv = (b) => new DataView(b.buffer, b.byteOffset, b.byteLength);
const utf8 = (b) => new TextDecoder().decode(b);
function dataUrl(u) {
  const m = /^data:([^;,]*)(;base64)?,(.*)$/s.exec(u);
  return m && { type: m[1], data: m[2] ? Uint8Array.from(atob(m[3].replace(/\s+/g, '')), (c) => c.charCodeAt(0)) : new TextEncoder().encode(decodeURIComponent(m[3])) };
}
/** Bytes as base64, in Node and in a browser. */
export function base64(b) {
  if (typeof Buffer !== 'undefined') return Buffer.from(b.buffer, b.byteOffset, b.byteLength).toString('base64');
  let s = '';
  for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode.apply(null, b.subarray(i, i + 0x8000));
  return btoa(s);
}
/** Reads a .glb or .gltf file: its JSON, and a function that gives the bytes of each buffer and picture. */
function open(b, beside) {
  let j, body = null;
  if (b.length >= 12 && dv(b).getUint32(0, true) === 0x46546c67) {
    const d = dv(b);
    if (d.getUint32(4, true) !== 2) throw new Error('glTF 1.0 is not supported; export it as glTF 2.0');
    for (let o = 12; o + 8 <= b.length;) {
      const len = d.getUint32(o, true), type = d.getUint32(o + 4, true), part = b.subarray(o + 8, o + 8 + len);
      if (type === 0x4e4f534a) j = JSON.parse(utf8(part)); else if (type === 0x004e4942 && !body) body = part;
      o += 8 + len;
    }
  } else try { j = JSON.parse(utf8(b)); } catch { throw new Error('not a glTF file'); }
  if (!j || !/^2\./.test(j.asset?.version || '')) throw new Error('not a glTF 2.0 file');
  const from = (uri) => dataUrl(uri)?.data || beside(decodeURIComponent(uri));
  const bufs = new Map();
  const buffer = (i) => { if (!bufs.has(i)) bufs.set(i, j.buffers[i].uri ? from(j.buffers[i].uri) : body); if (!bufs.get(i)) throw new Error('its data is missing'); return bufs.get(i); };
  const view = (i) => { const v = j.bufferViews[i]; return buffer(v.buffer).subarray(v.byteOffset || 0, (v.byteOffset || 0) + v.byteLength); };
  return { j, view, from };
}
// One accessor's bytes, tightly packed, with sparse values filled in.
function packed(j, view, i) {
  const a = j.accessors[i], n = COUNT[a.type], size = COMP[a.componentType][1], row = n * size, out = new Uint8Array(a.count * row);
  if (a.bufferView != null) {
    const src = view(a.bufferView), step = j.bufferViews[a.bufferView].byteStride || row, off = a.byteOffset || 0;
    if (off + (a.count - 1) * step + row > src.length) throw new Error('its data is cut short');
    for (let k = 0; k < a.count; k++) out.set(src.subarray(off + k * step, off + k * step + row), k * row);
  }
  if (a.sparse) {
    const { indices: I, values: V, count } = a.sparse, is = view(I.bufferView), vs = view(V.bufferView), isd = dv(is), [get, isz] = COMP[I.componentType];
    for (let k = 0; k < count; k++) { const at = isd[get]((I.byteOffset || 0) + k * isz, true); out.set(vs.subarray((V.byteOffset || 0) + k * row, (V.byteOffset || 0) + (k + 1) * row), at * row); }
  }
  return out;
}
const imageType = (b) => (b[0] === 0x89 && b[1] === 0x50 ? 'image/png' : b[0] === 0xff && b[1] === 0xd8 ? 'image/jpeg' : utf8(b.subarray(8, 12)) === 'WEBP' ? 'image/webp' : '');

/**
 * Packs a model's bytes for the page: { data: "data:model/gltf-binary;base64,…", triangles, clips, materials, bytes, notes }.
 * beside(name) gives the bytes of a file the .gltf names (its .bin, its pictures), or throws.
 */
export function packGltfBytes(bytes, beside = (name) => { throw new Error(`no file ${name} beside it`); }) {
  const { j, view, from } = open(bytes, beside), notes = [];
  for (const x of j.extensionsRequired || []) if (!FINE.has(x)) throw new Error(`it needs ${x}, which the page can't read${HOW[x] ? `; ${HOW[x]}` : ''}`);
  const out = { asset: { version: '2.0', generator: 'BetterArtifacts tools/gltf.mjs' }, accessors: [], bufferViews: [], meshes: [], materials: [], nodes: [] };
  const chunks = [];
  let size = 0, triangles = 0;
  const put = (buf) => {
    while (size % 4) { chunks.push(new Uint8Array(1)); size++; }
    out.bufferViews.push({ buffer: 0, byteOffset: size, byteLength: buf.length });
    chunks.push(buf); size += buf.length;
    return out.bufferViews.length - 1;
  };
  const accs = new Map(), acc = (i) => {
    if (!accs.has(i)) {
      const a = j.accessors?.[i];
      if (!a || !COMP[a.componentType] || !COUNT[a.type]) throw new Error('its data is not readable');
      out.accessors.push({ bufferView: put(packed(j, view, i)), componentType: a.componentType, count: a.count, type: a.type, ...(a.normalized ? { normalized: true } : {}) });
      accs.set(i, out.accessors.length - 1);
    }
    return accs.get(i);
  };
  // pictures: only the base color ones
  const texs = new Map(), tex = (t) => {
    if (!t) return null;
    if (!texs.has(t.index)) {
      const T = j.textures?.[t.index] || {}, src = T.extensions?.EXT_texture_webp?.source ?? T.source, im = j.images?.[src];
      let bytes = null;
      if (im) bytes = im.uri ? from(im.uri) : view(im.bufferView);
      const type = bytes && imageType(bytes);
      if (!type) { notes.push(`a base color picture${im?.name ? ` (${im.name})` : ''} is not PNG, JPEG or WebP and is left out`); texs.set(t.index, null); }
      else {
        out.images ||= []; out.textures ||= []; out.samplers ||= [];
        out.images.push({ bufferView: put(bytes), mimeType: type });
        const s = j.samplers?.[T.sampler] || {};
        out.samplers.push({ ...(s.magFilter ? { magFilter: s.magFilter } : {}), wrapS: s.wrapS || 10497, wrapT: s.wrapT || 10497 });
        out.textures.push({ source: out.images.length - 1, sampler: out.samplers.length - 1 });
        texs.set(t.index, out.textures.length - 1);
      }
    }
    const index = texs.get(t.index), x = t.extensions?.KHR_texture_transform;
    if (index == null) return null;
    return { index, texCoord: x?.texCoord ?? t.texCoord ?? 0, ...(x ? { extensions: { KHR_texture_transform: { offset: x.offset, scale: x.scale, rotation: x.rotation } } } : {}) };
  };
  out.materials = (j.materials || []).map((m, i) => {
    const sg = m.extensions?.KHR_materials_pbrSpecularGlossiness, p = m.pbrMetallicRoughness || {}, t = tex(sg ? sg.diffuseTexture : p.baseColorTexture);
    return { name: m.name || `material ${i + 1}`, pbrMetallicRoughness: { baseColorFactor: (sg ? sg.diffuseFactor : p.baseColorFactor) || [1, 1, 1, 1], ...(t ? { baseColorTexture: t } : {}) }, ...(m.alphaMode && m.alphaMode !== 'OPAQUE' ? { alphaMode: m.alphaMode, alphaCutoff: m.alphaCutoff ?? 0.5 } : {}) };
  });
  out.meshes = (j.meshes || []).map((m) => ({
    name: m.name, ...(m.weights ? { weights: m.weights } : {}),
    primitives: m.primitives.filter((p) => {
      if ((p.mode ?? 4) === 4 && p.attributes?.POSITION != null) return true;
      notes.push(`${m.name || 'a mesh'} has lines, points or strips, which are left out`);
      return false;
    }).map((p) => {
      triangles += Math.floor(j.accessors[p.indices ?? p.attributes.POSITION].count / 3);
      const pick = (at) => Object.fromEntries(Object.entries(at).filter(([k]) => KEEP.includes(k)).map(([k, i]) => [k, acc(i)]));
      return { attributes: pick(p.attributes), ...(p.indices != null ? { indices: acc(p.indices) } : {}), ...(p.material != null ? { material: p.material } : {}), ...(p.targets ? { targets: p.targets.map((t) => pick({ ...(t.POSITION != null ? { POSITION: t.POSITION } : {}), ...(t.NORMAL != null ? { NORMAL: t.NORMAL } : {}) })) } : {}) };
    }),
  }));
  if (!triangles) throw new Error('it has no triangles');
  out.nodes = (j.nodes || []).map((n) => Object.fromEntries(['name', 'children', 'translation', 'rotation', 'scale', 'matrix', 'mesh', 'skin', 'weights'].filter((k) => n[k] != null).map((k) => [k, n[k]])));
  const sc = j.scenes?.[j.scene ?? 0];
  if (sc) { out.scene = 0; out.scenes = [{ nodes: sc.nodes || [] }]; }
  if (j.skins) out.skins = j.skins.map((s) => ({ joints: s.joints, ...(s.inverseBindMatrices != null ? { inverseBindMatrices: acc(s.inverseBindMatrices) } : {}) }));
  if (j.animations?.length) out.animations = j.animations.map((a, i) => ({
    name: a.name || `clip ${i + 1}`, channels: a.channels.filter((c) => c.target?.node != null && ['translation', 'rotation', 'scale', 'weights'].includes(c.target.path)).map((c) => ({ sampler: c.sampler, target: { node: c.target.node, path: c.target.path } })),
    samplers: a.samplers.map((s) => ({ input: acc(s.input), output: acc(s.output), ...(s.interpolation ? { interpolation: s.interpolation } : {}) })),
  }));
  for (const k of ['materials', 'skins']) if (!out[k]?.length) delete out[k];
  while (size % 4) { chunks.push(new Uint8Array(1)); size++; }
  out.buffers = [{ byteLength: size }];
  let head = new TextEncoder().encode(JSON.stringify(out));
  if (head.length % 4) { const padded = new Uint8Array(head.length + 4 - (head.length % 4)).fill(0x20); padded.set(head); head = padded; }
  const glb = new Uint8Array(28 + head.length + size), d = dv(glb);
  [0x46546c67, 2, glb.length, head.length, 0x4e4f534a].forEach((x, i) => d.setUint32(i * 4, x, true));
  glb.set(head, 20);
  d.setUint32(20 + head.length, size, true); d.setUint32(24 + head.length, 0x004e4942, true);
  let o = 28 + head.length;
  for (const c of chunks) { glb.set(c, o); o += c.length; }
  return { data: 'data:model/gltf-binary;base64,' + base64(glb), bytes: glb.length, triangles, clips: (out.animations || []).map((a) => a.name), materials: (out.materials || []).map((m) => m.name), pictures: out.images?.length || 0, notes: [...new Set(notes)] };
}
