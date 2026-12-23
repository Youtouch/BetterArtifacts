// Files from drawing, camera and 3D programs as ones every browser shows, with the page maker's own readers. No other program needed.
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { basename, dirname, extname, join } from 'node:path';
import { writePng } from './png.mjs';

// The page maker's own lists (maker/page.js, raster.js, mesh.js; test/plain.test.mjs keeps them the same), here so that a build that meets no such file loads none of its readers
export const ART = ['psd', 'aseprite', 'ase', 'kra', 'ora', 'tga'], MESH = ['fbx', 'stl', 'ply'];
export const RAW = ['cr2', 'cr3', 'nef', 'nrw', 'arw', 'sr2', 'dng', 'orf', 'rw2', 'raf', 'pef', 'srw', '3fr', 'erf', 'mrw'], RASTER = ['tif', 'tiff', 'exr', 'hdr', ...RAW];
/** What `plain` reads. */
export const READ = [...ART, ...RASTER, ...MESH];

// RGBA the way EXIF says to hold it (1 to 8)
function upright({ w, h, data }, turn) {
  if (!(turn > 1 && turn < 9)) return { w, h, data };
  const W = turn > 4 ? h : w, H = turn > 4 ? w : h, out = Buffer.alloc(W * H * 4), a = new Uint32Array(data.buffer.slice(data.byteOffset, data.byteOffset + w * h * 4)), b = new Uint32Array(out.buffer, out.byteOffset, W * H);
  const from = [null, null, (x, y) => [w - 1 - x, y], (x, y) => [w - 1 - x, h - 1 - y], (x, y) => [x, h - 1 - y], (x, y) => [y, x], (x, y) => [y, h - 1 - x], (x, y) => [w - 1 - y, h - 1 - x], (x, y) => [w - 1 - y, x]][turn];
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const [i, j] = from(x, y); b[y * W + x] = a[j * w + i]; }
  return { w: W, h: H, data: out };
}
// A camera's JPEG that doesn't say which way is up: put it in front, where browsers look
const exif = (turn) => Buffer.from([0xff, 0xe1, 0, 34, 0x45, 0x78, 0x69, 0x66, 0, 0, 0x4d, 0x4d, 0, 42, 0, 0, 0, 8, 0, 1, 0x01, 0x12, 0, 3, 0, 0, 0, 1, 0, turn, 0, 0, 0, 0, 0, 0]);
const isPicture = (b) => b[0] === 0x89 || (b[0] === 0xff && b[1] === 0xd8) || b.toString('latin1', 8, 12) === 'WEBP';

/** A model's picture by its name: the one in the file, or one beside it or in a folder for them. */
function skins(file) {
  const dir = dirname(file), stem = (n) => basename(n.split('\\').join('/')).replace(/\.[^.]+$/, '').toLowerCase();
  return async (name, inside) => {
    let b = inside && Buffer.from(inside), n = name;
    if (!b) for (const d of ['.', 'textures', 'Textures', 'tex', '../textures', '../Textures', `${stem(file)}.fbm`].map((x) => join(dir, x)).filter(existsSync)) { const hit = readdirSync(d).find((f) => stem(f) === stem(name) && /\.(png|jpe?g|webp|tga|psd|tiff?)$/i.test(f)); if (hit) { b = readFileSync(join(d, hit)); n = hit; break; } }
    if (!b) return null;
    if (isPicture(b)) return new Uint8Array(b);
    try { return new Uint8Array((await plain(n, b)).bytes); } catch { return null; }
  };
}

/** { bytes, ext, note } of a file a browser can't show; throws with a reason when it can't be read. */
export async function plain(file, b = readFileSync(file)) {
  const e = extname(file).slice(1).toLowerCase(), bytes = new Uint8Array(b);
  if (ART.includes(e)) { const { artPicture } = await import('../maker/art.js'), a = await artPicture(bytes, e); return { bytes: Buffer.from(await a.blob.arrayBuffer()), ext: 'png', note: a.note || '' }; }
  if (MESH.includes(e)) { const { readMesh } = await import('../maker/mesh.js'), m = await readMesh(bytes, e, { picture: skins(file) }); return { bytes: Buffer.from(m.glb), ext: 'glb', note: m.notes.length ? `left out: ${m.notes.join('; ')}` : '' }; }
  const { readRaster } = await import('../maker/raster.js'), r = await readRaster(bytes, e);
  if (r.jpeg) { const j = Buffer.from(r.jpeg); return { bytes: r.turn > 1 ? Buffer.concat([j.subarray(0, 2), exif(r.turn), j.subarray(2)]) : j, ext: 'jpg', note: '' }; }
  const u = upright({ w: r.w, h: r.h, data: Buffer.from(r.data.buffer, r.data.byteOffset, r.data.length) }, r.turn);
  return { bytes: writePng(u), ext: 'png', note: r.about || '' };
}
