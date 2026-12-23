// glTF models for the 3D panel: reads a .glb, or a .gltf with its .bin and pictures beside it, and packs what the panel
// draws into one small .glb: triangles, normals, texture coordinates, vertex colors, skins, morph targets, the base
// color pictures and the animation clips. Normal and roughness maps, tangents, cameras and lights are left out, since
// the panel does not draw them. No dependency; used by review.mjs (config "data.models"). The packing is in gltf-pack.mjs.
//   node tools/gltf.mjs model.glb        says what is in it and what the page would carry
import { readFileSync, existsSync } from 'node:fs';
import { dirname, resolve, sep, extname } from 'node:path';
import { pathToFileURL } from 'node:url';
import { packGltfBytes } from './gltf-pack.mjs';

/** Packs a model file for the page: { data: "data:model/gltf-binary;base64,…", triangles, clips, materials, bytes, notes }. */
export function packGltf(file) {
  const dir = dirname(resolve(file));
  return packGltfBytes(readFileSync(file), (path) => {
    const f = resolve(dir, path);
    if (/^[a-z][\w+.-]*:/i.test(path) || !(f + sep).startsWith(dir + sep)) throw new Error(`it points at ${path}, outside its own folder`);
    if (!existsSync(f)) throw new Error(`no file ${path} beside it`);
    return readFileSync(f);
  });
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
