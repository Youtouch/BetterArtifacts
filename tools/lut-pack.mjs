// Color look-up tables for the lut panel: reads a .cube file (3D, any size up to 65) into the small form the page
// carries. The strips Unity and Unreal use (1024x32, 256x16 .png) are read by the page itself.
// The page maker (maker/) runs it in the browser, so nothing here may import a Node module.
import { base64 } from './gltf-pack.mjs';

/** "data:application/x-lut;size=33;base64,…": size³ colors, red fastest, then green, then blue, each 16-bit RGB. */
export function packCubeText(text) {
  let n = 0, lo = [0, 0, 0], hi = [1, 1, 1];
  const v = [];
  for (const raw of text.split('\n')) {
    const line = raw.trim();
    if (!line || line.startsWith('#') || /^TITLE/i.test(line)) continue;
    const p = line.split(/\s+/);
    if (/^LUT_3D_SIZE$/i.test(p[0])) n = +p[1];
    else if (/^LUT_1D_SIZE$/i.test(p[0])) throw new Error('it is a 1D table; export a 3D one');
    else if (/^DOMAIN_MIN$/i.test(p[0])) lo = p.slice(1, 4).map(Number);
    else if (/^DOMAIN_MAX$/i.test(p[0])) hi = p.slice(1, 4).map(Number);
    else if (/^[-+.\d]/.test(p[0]) && p.length >= 3) for (let i = 0; i < 3; i++) v.push(+p[i]);
  }
  if (!Number.isInteger(n) || n < 2 || n > 65) throw new Error('it has no LUT_3D_SIZE from 2 to 65');
  if (v.length !== n * n * n * 3 || v.some((x) => !Number.isFinite(x))) throw new Error(`it should have ${n * n * n} colors, and has ${Math.floor(v.length / 3)}`);
  if (lo.some((x) => x !== 0) || hi.some((x) => x !== 1)) throw new Error('its input range is not 0 to 1 (a table for log or HDR footage); bake one for the picture as the player sees it');
  // a 65 table is thinned to 33: enough for a preview, at an eighth of the size
  const step = n === 65 ? 2 : 1, m = n === 65 ? 33 : n, out = new Uint8Array(m * m * m * 6), d = new DataView(out.buffer);
  let o = 0, clipped = 0;
  for (let b = 0; b < m; b++) for (let g = 0; g < m; g++) for (let r = 0; r < m; r++) for (let c = 0; c < 3; c++) {
    const x = v[((b * step * n + g * step) * n + r * step) * 3 + c];
    if (x < -0.001 || x > 1.001) clipped++;
    d.setUint16(o, Math.round(Math.min(1, Math.max(0, x)) * 65535), true); o += 2;
  }
  return { data: `data:application/x-lut;size=${m};base64,${base64(out)}`, size: n, clipped };
}
