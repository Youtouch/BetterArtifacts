// glTF models for the 3D panel: reads a .glb, or a .gltf with its .bin and pictures beside it, and packs what the panel
// draws into one small .glb: triangles, normals, texture coordinates, vertex colors, skins, morph targets, the base
// color pictures and the animation clips. Normal and roughness maps, tangents, cameras and lights are left out, since
// the panel does not draw them. No dependency; used by review.mjs (config "data.models").
//   node tools/gltf.mjs model.glb        says what is in it and what the page would carry
import { readFileSync, existsSync } from 'node:fs';
import { dirname, join, resolve, sep, extname } from 'node:path';
import { pathToFileURL } from 'node:url';

const COMP = { 5120: ['readInt8', 1], 5121: ['readUInt8', 1], 5122: ['readInt16LE', 2], 5123: ['readUInt16LE', 2], 5125: ['readUInt32LE', 4], 5126: ['readFloatLE', 4] };
const COUNT = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT2: 4, MAT3: 9, MAT4: 16 };
const KEEP = ['POSITION', 'NORMAL', 'TEXCOORD_0', 'TEXCOORD_1', 'COLOR_0', 'JOINTS_0', 'WEIGHTS_0'];
// What a page can draw although a file says it is required. Anything else required changes the shape of the data.
const FINE = new Set(['KHR_texture_transform', 'KHR_mesh_quantization', 'KHR_materials_unlit', 'KHR_materials_pbrSpecularGlossiness', 'KHR_materials_emissive_strength', 'KHR_lights_punctual', 'EXT_texture_webp']);
const HOW = { KHR_draco_mesh_compression: 'export it without Draco compression', EXT_meshopt_compression: 'export it without meshopt compression', KHR_texture_basisu: 'export its pictures as PNG or JPEG, not KTX2' };

function dataUrl(u) {
  const m = /^data:([^;,]*)(;base64)?,(.*)$/s.exec(u);
  return m && { type: m[1], data: Buffer.from(m[2] ? m[3] : decodeURIComponent(m[3]), m[2] ? 'base64' : 'utf8') };
}
/** Reads a .glb or .gltf file: its JSON, and a function that gives the bytes of each buffer and picture. */
function open(file) {
  const b = readFileSync(file), dir = dirname(resolve(file));
  let j, body = null;
  if (b.length >= 12 && b.readUInt32LE(0) === 0x46546c67) {
    if (b.readUInt32LE(4) !== 2) throw new Error('glTF 1.0 is not supported; export it as glTF 2.0');
    for (let o = 12; o + 8 <= b.length;) {
      const len = b.readUInt32LE(o), type = b.readUInt32LE(o + 4), part = b.subarray(o + 8, o + 8 + len);
      if (type === 0x4e4f534a) j = JSON.parse(part.toString('utf8')); else if (type === 0x004e4942 && !body) body = part;
      o += 8 + len;
    }
  } else try { j = JSON.parse(b.toString('utf8')); } catch { throw new Error('not a glTF file'); }
  if (!j || !/^2\./.test(j.asset?.version || '')) throw new Error('not a glTF 2.0 file');
  const from = (uri) => {
    const d = dataUrl(uri);
    if (d) return d.data;
    const path = decodeURIComponent(uri), f = resolve(dir, path);
    if (/^[a-z][\w+.-]*:/i.test(path) || !(f + sep).startsWith(dir + sep)) throw new Error(`it points at ${path}, outside its own folder`);
    if (!existsSync(f)) throw new Error(`no file ${path} beside it`);
    return readFileSync(f);
  };
  const bufs = new Map();
  const buffer = (i) => { if (!bufs.has(i)) bufs.set(i, j.buffers[i].uri ? from(j.buffers[i].uri) : body); if (!bufs.get(i)) throw new Error('its data is missing'); return bufs.get(i); };
  const view = (i) => { const v = j.bufferViews[i]; return buffer(v.buffer).subarray(v.byteOffset || 0, (v.byteOffset || 0) + v.byteLength); };
  return { j, view, from };
}
// One accessor's bytes, tightly packed, with sparse values filled in.
function packed(j, view, i) {
  const a = j.accessors[i], n = COUNT[a.type], size = COMP[a.componentType][1], row = n * size, out = Buffer.alloc(a.count * row);
  if (a.bufferView != null) {
    const src = view(a.bufferView), step = j.bufferViews[a.bufferView].byteStride || row, off = a.byteOffset || 0;
    if (off + (a.count - 1) * step + row > src.length) throw new Error('its data is cut short');
    for (let k = 0; k < a.count; k++) src.copy(out, k * row, off + k * step, off + k * step + row);
  }
  if (a.sparse) {
    const { indices: I, values: V, count } = a.sparse, is = view(I.bufferView), vs = view(V.bufferView), [get, isz] = COMP[I.componentType];
    for (let k = 0; k < count; k++) { const at = is[get]((I.byteOffset || 0) + k * isz); vs.copy(out, at * row, (V.byteOffset || 0) + k * row, (V.byteOffset || 0) + (k + 1) * row); }
  }
  return out;
}
const imageType = (b) => (b[0] === 0x89 && b[1] === 0x50 ? 'image/png' : b[0] === 0xff && b[1] === 0xd8 ? 'image/jpeg' : b.subarray(8, 12).toString() === 'WEBP' ? 'image/webp' : '');

/** Packs a model file for the page: { data: "data:model/gltf-binary;base64,…", triangles, clips, materials, bytes, notes }. */
export function packGltf(file) {
  const { j, view, from } = open(file), notes = [];
  for (const x of j.extensionsRequired || []) if (!FINE.has(x)) throw new Error(`it needs ${x}, which the page can't read${HOW[x] ? `; ${HOW[x]}` : ''}`);
  const out = { asset: { version: '2.0', generator: 'BetterArtifacts tools/gltf.mjs' }, accessors: [], bufferViews: [], meshes: [], materials: [], nodes: [] };
  const chunks = [];
  let size = 0, triangles = 0;
  const put = (buf) => {
    while (size % 4) { chunks.push(Buffer.alloc(1)); size++; }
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
  while (size % 4) { chunks.push(Buffer.alloc(1)); size++; }
  out.buffers = [{ byteLength: size }];
  let head = Buffer.from(JSON.stringify(out));
  if (head.length % 4) head = Buffer.concat([head, Buffer.alloc(4 - (head.length % 4), 0x20)]);
  const h = Buffer.alloc(20), b = Buffer.alloc(8);
  h.writeUInt32LE(0x46546c67, 0); h.writeUInt32LE(2, 4); h.writeUInt32LE(28 + head.length + size, 8); h.writeUInt32LE(head.length, 12); h.writeUInt32LE(0x4e4f534a, 16);
  b.writeUInt32LE(size, 0); b.writeUInt32LE(0x004e4942, 4);
  const glb = Buffer.concat([h, head, b, ...chunks]);
  return { data: 'data:model/gltf-binary;base64,' + glb.toString('base64'), bytes: glb.length, triangles, clips: (out.animations || []).map((a) => a.name), materials: (out.materials || []).map((m) => m.name), pictures: out.images?.length || 0, notes: [...new Set(notes)] };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const files = process.argv.slice(2);
  if (!files.length || files.some((f) => !/^\.(glb|gltf)$/i.test(extname(f)))) { console.error('usage: node tools/gltf.mjs <model.glb | model.gltf>...'); process.exit(2); }
  for (const f of files) try {
    const m = packGltf(f);
    console.log(`${f}: ${m.triangles} triangles; materials ${m.materials.join(', ') || 'none'}; ${m.pictures} picture${m.pictures === 1 ? '' : 's'}; clips ${m.clips.join(', ') || 'none'}; ${Math.round(m.bytes / 1024)} KB in the page`);
    for (const n of m.notes) console.log(`  note: ${n}`);
  } catch (e) { console.log(`${f}: ${e.message}`); process.exitCode = 1; }
}
