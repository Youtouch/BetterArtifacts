// The files in a .zip, so a web build or a client's folder can be dropped as it came. Reads the list at the end of the file.
const MOST = 600e6;
/** [{ path, bytes }] for every file in a zip (a Uint8Array); hidden files and macOS leftovers stay out. */
export async function unzip(b) {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength), out = [];
  let e = b.length - 22; while (e >= 0 && v.getUint32(e, true) !== 0x06054b50) e--;
  if (e < 0) throw new Error('This .zip could not be read. Unpack it, then drop the files inside.');
  let p = v.getUint32(e + 16, true), sum = 0;
  for (let i = 0, n = v.getUint16(e + 10, true); i < n && p + 46 <= b.length && v.getUint32(p, true) === 0x02014b50; i++) {
    const flags = v.getUint16(p + 8, true), how = v.getUint16(p + 10, true), size = v.getUint32(p + 20, true), full = v.getUint32(p + 24, true), len = v.getUint16(p + 28, true), at = v.getUint32(p + 42, true);
    const path = new TextDecoder().decode(b.subarray(p + 46, p + 46 + len)).replace(/\\/g, '/').replace(/^\/+/, '');
    p += 46 + len + v.getUint16(p + 30, true) + v.getUint16(p + 32, true);
    if (path.endsWith('/') || path.split('/').some((x) => x.startsWith('.') || x === '__MACOSX')) continue;
    if (flags & 1) throw new Error('This .zip has a password. Unpack it, then drop the files inside.');
    if (![0, 8].includes(how) || at === 0xffffffff) throw new Error('This .zip is packed in a way that is not read here. Unpack it, then drop the files inside.');
    if ((sum += full) > MOST) throw new Error('This .zip is very big. Unpack it, then drop the files you need.');
    const from = at + 30 + v.getUint16(at + 26, true) + v.getUint16(at + 28, true), raw = b.subarray(from, from + size);
    out.push({ path, bytes: how ? new Uint8Array(await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer()) : raw.slice() });
  }
  return out;
}
