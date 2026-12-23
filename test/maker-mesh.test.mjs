// The page maker's own readers for 3D files (maker/mesh.js). The .fbx files were written by Blender 5.3 from the scenes the .txt
// files describe: every corner's place in the world, as Blender itself worked it out.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { readMesh } from '../maker/mesh.js';
import { packGltfBytes } from '../tools/gltf-pack.mjs';

const at = (f) => fileURLToPath(new URL(`./files/models/${f}`, import.meta.url)), bytes = (f) => new Uint8Array(readFileSync(at(f))), places = (f) => readFileSync(at(f), 'utf8').trim().split('\n').map((l) => l.split(' ').map(Number));
const mul = (a, b) => { const o = []; for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) o.push([0, 1, 2, 3].reduce((s, k) => s + a[k * 4 + r] * b[c * 4 + k], 0)); return o; };
const put = (m, x, y, z, w = 1) => [0, 1, 2].map((r) => m[r] * x + m[4 + r] * y + m[8 + r] * z + m[12 + r] * w);
/** A .glb as its reader would place it: triangles with corners and normals in the world, at a moment of its first animation. */
function look(glb, time = null) {
  const jl = new DataView(glb.buffer, glb.byteOffset).getUint32(12, true), j = JSON.parse(new TextDecoder().decode(glb.subarray(20, 20 + jl))), bin = glb.subarray(28 + jl);
  const list = (i) => { const a = j.accessors[i], o = j.bufferViews[a.bufferView].byteOffset, T = { 5126: Float32Array, 5125: Uint32Array, 5123: Uint16Array }[a.componentType], n = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 }[a.type]; return { n, a: new T(bin.slice(o, o + a.count * n * T.BYTES_PER_ELEMENT).buffer) }; };
  const nodes = j.nodes.map((n) => ({ ...n }));
  if (time != null) for (const c of j.animations[0].channels) { const s = j.animations[0].samplers[c.sampler], t = list(s.input).a, { a, n } = list(s.output); let i = 0; while (i < t.length - 2 && t[i + 1] <= time) i++; const u = Math.min(1, (time - t[i]) / (t[i + 1] - t[i])); nodes[c.target.node][c.target.path] = Array.from({ length: n }, (_, k) => a[i * n + k] * (1 - u) + a[(i + 1) * n + k] * u); }
  const local = (n) => { if (n.matrix) return n.matrix; let q = n.rotation || [0, 0, 0, 1]; const l = Math.hypot(...q), [x, y, z, w] = q.map((v) => v / l), s = n.scale || [1, 1, 1], t = n.translation || [0, 0, 0]; return [(1 - 2 * (y * y + z * z)) * s[0], 2 * (x * y + z * w) * s[0], 2 * (x * z - y * w) * s[0], 0, 2 * (x * y - z * w) * s[1], (1 - 2 * (x * x + z * z)) * s[1], 2 * (y * z + x * w) * s[1], 0, 2 * (x * z + y * w) * s[2], 2 * (y * z - x * w) * s[2], (1 - 2 * (x * x + y * y)) * s[2], 0, ...t, 1]; };
  const W = [], walk = (i, m) => { W[i] = mul(m, local(nodes[i])); for (const c of nodes[i].children || []) walk(c, W[i]); }; for (const r of j.scenes[0].nodes) walk(r, [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
  const tris = [];
  j.nodes.forEach((n, i) => {
    if (n.mesh == null) return; const skin = n.skin != null && j.skins[n.skin], back = skin && list(skin.inverseBindMatrices).a;
    for (const p of j.meshes[n.mesh].primitives) {
      const v = list(p.attributes.POSITION).a, nr = p.attributes.NORMAL != null && list(p.attributes.NORMAL).a, J = skin && list(p.attributes.JOINTS_0).a, w = skin && list(p.attributes.WEIGHTS_0).a, idx = list(p.indices).a;
      const place = (k) => { if (!skin) return put(W[i], v[k * 3], v[k * 3 + 1], v[k * 3 + 2]); const o = [0, 0, 0]; for (let c = 0; c < 4; c++) if (w[k * 4 + c]) put(mul(W[skin.joints[J[k * 4 + c]]], Array.from(back.slice(J[k * 4 + c] * 16, J[k * 4 + c] * 16 + 16))), v[k * 3], v[k * 3 + 1], v[k * 3 + 2]).forEach((x, z) => { o[z] += x * w[k * 4 + c]; }); return o; };
      for (let t = 0; t < idx.length; t += 3) tris.push({ p: [0, 1, 2].map((c) => place(idx[t + c])), n: nr && !skin ? put(W[i], nr[idx[t] * 3], nr[idx[t] * 3 + 1], nr[idx[t] * 3 + 2], 0) : null, mat: j.materials?.[p.material]?.name });
    }
  });
  return { j, tris };
}
const far = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
function same(tris, want, msg) { const have = tris.flatMap((t) => t.p); for (const [A, B] of [[have, want], [want, have]]) for (const a of A) assert.ok(B.some((b) => far(a, b) < 0.0005), `${msg}: ${a.map((x) => x.toFixed(3))}`); }
const facing = ({ p: [a, b, c] }) => { const u = b.map((x, i) => x - a[i]), v = c.map((x, i) => x - a[i]); return [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]; };

test('FBX: parts, materials and the picture inside, where Blender has them', async () => {
  const r = await readMesh(bytes('parts.fbx'), 'fbx', { picture: async (name, inside) => { assert.equal(name, 'checker.png'); return inside; } }), { j, tris } = look(r.glb);
  assert.deepEqual(r.notes, []); same(tris, places('parts.txt'), 'a corner is off');
  assert.equal(tris.length, 180); assert.equal(tris.filter((t) => t.mat === 'blue').length, 2); assert.equal(tris.filter((t) => t.mat === 'red').length, 10);
  assert.ok(tris.every((t) => { const f = facing(t); return f[0] * t.n[0] + f[1] * t.n[1] + f[2] * t.n[2] > 0; }), 'every surface faces the way its normals say');
  const m = packGltfBytes(r.glb); assert.equal(m.pictures, 1); assert.deepEqual(j.materials.find((x) => x.name === 'red').pbrMetallicRoughness.baseColorFactor.map((x) => +x.toFixed(2)), [0.8, 0.1, 0.1, 1]);
  const none = await readMesh(bytes('parts.fbx'), 'fbx'); assert.match(none.notes[0], /checker\.png \(drop it together/);
});
test('FBX: bones bend the shape as they do in Blender, at three moments', async () => {
  const r = await readMesh(bytes('arm.fbx'), 'fbx'), m = packGltfBytes(r.glb); assert.equal(m.clips.length, 1);
  for (const [frame, t] of [[1, 0], [7, 0.25], [13, 0.5]]) same(look(r.glb, t).tris, places(`arm-${frame}.txt`), `frame ${frame}`);
});
// written by hand, the way Unity's exporter and Maya write text: one bent surface, an offset of its own, a mirrored parent, a curve
const TEXT = `; FBX 7.4.0 project file
FBXHeaderExtension:  { FBXHeaderVersion: 1003
	FBXVersion: 7400 }
GlobalSettings:  { Properties70:  { P: "UpAxis", "int", "Integer", "",1
 P: "UnitScaleFactor", "double", "Number", "",100 } }
Objects:  {
	Geometry: 10, "Geometry::Shape", "Mesh" {
		Vertices: *18 { a: 0,0,0, 4,0,0, 4,4,0,
 2,1,0, 0,4,0, 9,9,9 }
		PolygonVertexIndex: *5 { a: 0,1,2,3,-5 }
		LayerElementMaterial: 0 { MappingInformationType: "AllSame"
			ReferenceInformationType: "IndexToDirect"
			Materials: *1 { a: 0 } }
	}
	Model: 20, "Model::Dad", "Null" { Properties70:  { P: "Lcl Scaling", "Lcl Scaling", "", "A",-1,1,1 } }
	Model: 21, "Model::Kid: one", "Mesh" { Properties70:  { P: "GeometricTranslation", "Vector3D", "Vector", "",0,0,1
			P: "Lcl Rotation", "Lcl Rotation", "", "A",90,0,0 } }
	Material: 30, "Material::Paint", "" { Properties70:  { P: "DiffuseColor", "Color", "", "A",1,0.5,0 } }
	AnimationStack: 40, "AnimStack::Take 001", "" { }
	AnimationLayer: 41, "AnimLayer::Base", "" { }
	AnimationCurveNode: 42, "AnimCurveNode::T", "" { Properties70:  { P: "d|X", "Number", "", "A",5 } }
	AnimationCurve: 43, "AnimCurve::", "" { KeyTime: *2 { a: 0,46186158000 }
		KeyValueFloat: *2 { a: 5,9 }
		KeyAttrFlags: *1 { a: 24840 }
		KeyAttrDataFloat: *4 { a: 0,0,218434821,0 }
		KeyAttrRefCount: *1 { a: 2 } }
}
Connections:  {
	C: "OO",20,0
	C: "OO",21,20
	C: "OO",10,21
	C: "OO",30,21
	C: "OO",41,40
	C: "OO",42,41
	C: "OP",42,20, "Lcl Translation"
	C: "OP",43,42, "d|X"
}
`;
test('FBX as text: a hollow shape, an offset, a mirrored parent and a drawn curve', async () => {
  const r = await readMesh(new TextEncoder().encode(TEXT), 'fbx'), { j, tris } = look(r.glb, 0);
  // the offset comes first (z + 1), then a quarter turn, then the mirror and the start of the curve
  same(tris, [[0, 0, 0], [4, 0, 0], [4, 4, 0], [2, 1, 0], [0, 4, 0]].map(([x, y, z]) => [5 - x, -(z + 1), y]), 'text');
  assert.equal(tris.length, 3); const size = tris.reduce((s, t) => s + Math.hypot(...facing(t)) / 2, 0); assert.ok(Math.abs(size - 10) < 1e-3, `the hollow stays hollow: ${size}`);
  assert.equal(j.materials[0].name, 'Paint'); assert.equal(j.animations[0].name, 'Take 001'); assert.equal(j.nodes[2].name, 'Kid: one');
  const half = look(r.glb, 0.5).tris[0].p[0][0] - tris[0].p[0][0], early = look(r.glb, 0.25).tris[0].p[0][0] - tris[0].p[0][0]; assert.ok(Math.abs(half - 2) < 0.01, 'half way'); assert.ok(early < 0.7 && early > 0.55, `starts softly: ${early}`);
});
test('FBX that can not be read says why', async () => {
  const no = (t, re) => assert.rejects(async () => readMesh(typeof t === 'string' ? new TextEncoder().encode(t) : t, 'fbx'), re);
  await no('hello', /not an FBX/); await no(TEXT.replace('7400', '6100'), /old kind of FBX \(6\.1\)/); await no(TEXT.replace('C: "OO",10,21', ''), /no surfaces/); await no(bytes('arm.fbx').slice(0, 9000), /cut short/);
});
test('STL, as bytes and as text, stands up; PLY keeps its colors', async () => {
  const tri = [[0, 0, 0], [1, 0, 0], [0, 0, 2]], bin = new Uint8Array(134), d = new DataView(bin.buffer); bin.set(new TextEncoder().encode('solid made by a program that starts with solid')); d.setUint32(80, 1, true); tri.flat().forEach((x, i) => d.setFloat32(96 + i * 4, x, true));
  const text = new TextEncoder().encode(`solid a\n facet normal 0 0 0\n  outer loop\n${tri.map((p) => `   vertex ${p.join(' ')}`).join('\n')}\n  endloop\n endfacet\nendsolid a`);
  for (const b of [bin, text]) same(look((await readMesh(b, 'stl')).glb).tris, [[0, 0, 0], [1, 0, 0], [0, 2, 0]], 'up is up');
  await assert.rejects(readMesh(new TextEncoder().encode('solid a\nendsolid a'), 'stl'), /no surfaces/);
  const ply = `ply\nformat ascii 1.0\ncomment by hand\nelement vertex 4\nproperty float x\nproperty float y\nproperty float z\nproperty uchar red\nproperty uchar green\nproperty uchar blue\nelement face 1\nproperty list uchar int vertex_indices\nend_header\n0 0 0 255 0 0\n1 0 0 0 255 0\n1 1 0 0 0 255\n0 1 0 255 255 255\n4 0 1 2 3\n`;
  const { j, tris } = look((await readMesh(new TextEncoder().encode(ply), 'ply')).glb); assert.equal(tris.length, 2); assert.ok(j.meshes[0].primitives[0].attributes.COLOR_0 != null);
  await assert.rejects(readMesh(new TextEncoder().encode(ply.replace(/\n4 0 1 2 3\n/, '\n4 0 1 2 9\n')), 'ply'), /corners that are not there/); await assert.rejects(readMesh(new TextEncoder().encode(ply.replace('element face 1', 'element face 0').replace(/\n4 0 1 2 3\n/, '\n')), 'ply'), /loose points/);
});
