// Reading the files someone drops, in their browser. Nothing here sends anything anywhere.
import { packGltfBytes } from '../tools/gltf-pack.mjs';
import { MESH, faces, readMesh } from './mesh.js';
import { TEXT, readText } from './doc.js';
import { aiffToWav } from './aiff.js';
import { heicPixels } from './heic.js';
import { ART, extOf, howToExport, kindOf } from './page.js';
import { artFrames, artPicture } from './art.js';
import { isPage, packPage } from '../tools/web-page.mjs';
import { RASTER, RAW, readRaster } from './raster.js';
import { unzip } from './zip.js';
import { canShrink, readClip, shrinkClip, toMp4 } from './video.js';

const MB = 1e6;
export const size = (n) => (n < 1000 ? `${n} bytes` : n < MB ? `${Math.round(n / 1000)} KB` : `${(n / MB).toFixed(n < 10 * MB ? 1 : 0)} MB`);
const once = (el, ok, bad = 'error', ms = 20000) => new Promise((yes, no) => { const t = setTimeout(() => no(new Error('timeout')), ms); el.addEventListener(ok, () => { clearTimeout(t); yes(); }, { once: true }); el.addEventListener(bad, () => { clearTimeout(t); no(new Error('unreadable')); }, { once: true }); });
export const dataUrl = (blob) => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = () => no(r.error); r.readAsDataURL(blob); });
const canvas = (w, h) => { const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); return c; };
const toBlob = (c, type, q) => new Promise((ok) => c.toBlob(ok, type, q));
const TYPES = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', jfif: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', svg: 'image/svg+xml', avif: 'image/avif', mp4: 'video/mp4', m4v: 'video/mp4', mov: 'video/mp4', webm: 'video/webm', ogv: 'video/ogg', mp3: 'audio/mpeg', wav: 'audio/wav', m4a: 'audio/mp4', aac: 'audio/aac', ogg: 'audio/ogg', oga: 'audio/ogg', opus: 'audio/ogg', flac: 'audio/flac' };
const EVERYWHERE = ['png', 'jpg', 'jpeg', 'jfif', 'gif', 'webp', 'svg'];

// EXIF counts eight ways to hold a camera: how to draw each one upright.
const TURNS = { 2: (x, w) => x.transform(-1, 0, 0, 1, w, 0), 3: (x, w, h) => x.transform(-1, 0, 0, -1, w, h), 4: (x, w, h) => x.transform(1, 0, 0, -1, 0, h), 5: (x) => x.transform(0, 1, 1, 0, 0, 0), 6: (x, w, h) => x.transform(0, 1, -1, 0, h, 0), 7: (x, w, h) => x.transform(0, -1, -1, 0, h, w), 8: (x, w) => x.transform(0, -1, 1, 0, 0, w) };
/** A raw file, TIFF, EXR or HDR as a picture every browser shows. */
async function shown(file, e) {
  const r = await readRaster(new Uint8Array(await file.arrayBuffer()), e), turn = TURNS[r.turn];
  if (r.jpeg && !turn) return { blob: new Blob([r.jpeg], { type: 'image/jpeg' }) };
  let from;
  if (r.jpeg) { from = new Image(); from.src = URL.createObjectURL(new Blob([r.jpeg], { type: 'image/jpeg' })); await once(from, 'load'); } else { from = canvas(r.w, r.h); from.getContext('2d').putImageData(new ImageData(r.data, r.w, r.h), 0, 0); }
  let c = from;
  if (turn) { c = r.turn > 4 ? canvas(r.h, r.w) : canvas(r.w, r.h); const x = c.getContext('2d'); turn(x, r.w, r.h); x.drawImage(from, 0, 0, r.w, r.h); }
  if (r.jpeg) URL.revokeObjectURL(from.src);
  const blob = await toBlob(c, r.jpeg ? 'image/jpeg' : 'image/png', 0.94); if (!blob) throw new Error('This picture is too big for this browser.');
  return { blob, about: r.about };
}
async function picture(blob, name, sheet = '') {
  const e = extOf(name);
  if (RASTER.includes(e)) {
    const r = await shown(blob, e), out = await picture(r.blob, r.blob.type === 'image/png' ? 'a.png' : 'a.jpg', sheet), note = [r.about, out.note].filter(Boolean).join(' ');
    return { ...out, ext: out.ext || (r.blob.type === 'image/png' ? 'png' : 'jpg'), ...(note ? { note } : {}) };
  }
  if (ART.includes(e)) { const a = await artPicture(new Uint8Array(await blob.arrayBuffer()), e), it = await picture(a.blob, 'art.png', sheet); return { ...it, ext: it.ext || 'png', note: [a.note, it.note].filter(Boolean).join(' ') || undefined }; }
  if (e === 'svg' || blob.type === 'image/svg+xml') { // an SVG with no size of its own has none in Firefox
    const text = await blob.text(), root = /<svg\b[^>]*>/i.exec(text)?.[0] || '', vb = /viewBox=["']\s*[-\d.e]+[\s,]+[-\d.e]+[\s,]+([\d.e]+)[\s,]+([\d.e]+)/i.exec(root);
    if (root && !(/\swidth=["'][\d.]+(px)?["']/i.test(root) && /\sheight=["'][\d.]+(px)?["']/i.test(root))) {
      let w = +(vb?.[1] || 1024), h = +(vb?.[2] || 1024); const k = Math.max(w, h) < 1024 ? 1024 / Math.max(w, h) : 1; w = Math.round(w * k); h = Math.round(h * k);
      blob = new Blob([text.replace(root, root.replace(/\s(width|height)=["'][^"']*["']/gi, '').replace(/^<svg/i, `<svg width="${w}" height="${h}"`))], { type: 'image/svg+xml' });
    }
  }
  const url = URL.createObjectURL(blob), im = new Image();
  im.src = url;
  const phone = /^hei[cf]$/.test(e);
  try { await once(im, 'load'); } catch {
    URL.revokeObjectURL(url); if (!phone) throw new Error('This picture can\'t be opened. Is the file complete?');
    const p = await heicPixels(new Uint8Array(await blob.arrayBuffer())), c = canvas(p.w, p.h); let d; try { d = new ImageData(p.data, p.w, p.h, p.p3 ? { colorSpace: 'display-p3' } : {}); } catch { d = new ImageData(p.data, p.w, p.h); }
    c.getContext('2d').putImageData(d, 0, 0); const out = await picture(await toBlob(c, 'image/jpeg', 0.92), 'photo.jpg', sheet); return { ...out, ext: out.ext || 'jpg' };
  }
  const w = im.naturalWidth || 1024, h = im.naturalHeight || 1024;
  const t = canvas(Math.min(96, w), Math.min(96, h)), cx = t.getContext('2d', { willReadFrequently: true });
  let clear = false;
  try { cx.drawImage(im, 0, 0, t.width, t.height); const d = cx.getImageData(0, 0, t.width, t.height).data; let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i] < 200) n++; clear = n > d.length / 4 * 0.02; } catch {}
  const redraw = async (max, type) => { const k = Math.min(1, max / Math.max(w, h)), c = canvas(w * k, h * k), x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(im, 0, 0, c.width, c.height); return { blob: await toBlob(c, type, 0.92), w: c.width, h: c.height }; };
  let out = { kind: 'picture', blob, w, h, clear, thumb: url };
  if (!EVERYWHERE.includes(e) && !['image/png', 'image/jpeg', 'image/gif', 'image/webp', 'image/svg+xml'].includes(blob.type)) { const r = await redraw(4096, phone ? 'image/jpeg' : 'image/png'); if (r.blob) out = { ...out, ...r, ext: phone ? 'jpg' : 'png' }; }
  // one of many: photos go in as large as a screen shows them; screenshots stay as they are
  else if (sheet === 'choose' && e !== 'gif' && e !== 'svg' && (Math.max(w, h) > 2000 || blob.size > 0.7 * MB)) {
    let r = await redraw(1800, 'image/webp');
    if (r.blob?.type !== 'image/webp' && !clear) r = await redraw(1800, 'image/jpeg');
    if (r.blob && r.blob.size < blob.size * 0.9) { out = { ...out, ...r, ext: r.blob.type === 'image/webp' ? 'webp' : r.blob.type === 'image/jpeg' ? 'jpg' : 'png', thumb: URL.createObjectURL(r.blob), smaller: true }; URL.revokeObjectURL(url); }
  }
  // a page people send around should open fast: big photos are made smaller, and the maker says so
  else if (e !== 'gif' && e !== 'svg' && (Math.max(w, h) > 4096 || blob.size > 6 * MB)) {
    const r = await redraw(4096, 'image/webp');
    if (r.blob && r.blob.type === 'image/webp' && r.blob.size < blob.size * 0.8) out = { ...out, ...r, ext: 'webp', full: { blob, w, h }, note: `Made smaller: ${size(blob.size)} is now ${size(r.blob.size)}.` };
  }
  return out;
}
const MUTE = 'Its sound is of a kind that can\'t be kept, so it plays without.';
async function clip(blob, name) {
  if (extOf(name) === 'mkv') { // OBS's own files: the same pictures and sound in an MP4, which every browser opens
    const r = (await toMp4(blob)) || (canShrink() ? await shrinkClip(blob, { side: 4096 }) : null);
    if (!r) throw new Error('This browser can\'t read this clip. Export it as MP4 (H.264), which plays everywhere.');
    return { ...await clip(r.blob, 'clip.mp4'), ext: 'mp4', ...(r.silent ? { note: MUTE } : {}) };
  }
  if (!TYPES[extOf(name)] && !blob.type) blob = new Blob([blob], { type: 'video/mp4' });
  if (/quicktime/.test(blob.type) || extOf(name) === 'mov') blob = new Blob([blob], { type: 'video/mp4' }); // most .mov files are MP4 inside
  const url = URL.createObjectURL(blob), v = document.createElement('video');
  v.muted = true; v.playsInline = true; v.preload = 'auto'; v.src = url;
  try { await once(v, 'loadedmetadata'); if (!v.videoWidth) throw new Error('no picture'); } catch { URL.revokeObjectURL(url); throw new Error('This browser can\'t play this clip. Export it as MP4 (H.264), which plays everywhere.'); }
  let dur = v.duration;
  if (!Number.isFinite(dur)) { v.currentTime = 1e7; await once(v, 'durationchange').catch(() => {}); dur = Number.isFinite(v.duration) ? v.duration : 0; } // screen recordings often don't say how long they are
  let thumb = '';
  try { v.currentTime = Math.min(dur / 3 || 0, 2); await once(v, 'seeked', 'error', 4000); const k = Math.min(1, 480 / v.videoWidth), c = canvas(v.videoWidth * k, v.videoHeight * k); c.getContext('2d').drawImage(v, 0, 0, c.width, c.height); thumb = c.toDataURL('image/jpeg', 0.8); } catch {}
  const audio = v.mozHasAudio ?? (v.audioTracks ? v.audioTracks.length > 0 : v.webkitAudioDecodedByteCount === 0 && v.readyState > 2 ? false : true);
  const kind = /mp4/.test(blob.type) ? await readClip(blob).then((m) => m.video.codec, () => '') : '', odd = /^hvc1/.test(kind) ? 'HEVC' : /^av01/.test(kind) ? 'AV1' : ''; // plays here, but not everywhere
  const out = { kind: 'clip', ...(odd ? { odd } : {}), blob, w: v.videoWidth, h: v.videoHeight, dur: Math.round(dur * 100) / 100, audio, thumb };
  v.removeAttribute('src'); v.load(); URL.revokeObjectURL(url);
  return out;
}
async function sound(blob, name) {
  if (/^aiff?$/.test(extOf(name))) return { ...await sound(new Blob([aiffToWav(new Uint8Array(await blob.arrayBuffer()))], { type: 'audio/wav' }), 'a.wav'), ext: 'wav' }; // only Safari plays AIFF
  const AC = window.OfflineAudioContext || window.webkitOfflineAudioContext;
  let buf;
  try { const b = await blob.arrayBuffer(), ac = new AC(1, 1, 44100); buf = await new Promise((ok, no) => { const p = ac.decodeAudioData(b, ok, no); p?.then?.(ok, no); }); } catch { throw new Error('This browser can\'t play this sound. MP3, WAV and M4A play everywhere.'); }
  // the outline, for its card
  const c = canvas(480, 270), x = c.getContext('2d'), d = buf.getChannelData(0), n = 96, step = Math.floor(d.length / n) || 1;
  let top = 0.01; const bars = Array.from({ length: n }, (_, i) => { let m = 0; for (let j = i * step; j < (i + 1) * step && j < d.length; j += 4) m = Math.max(m, Math.abs(d[j])); top = Math.max(top, m); return m; });
  x.fillStyle = '#14171d'; x.fillRect(0, 0, 480, 270); x.fillStyle = '#8b8bff';
  bars.forEach((m, i) => { const h = Math.max(2, (m / top) * 200); x.fillRect(i * 5 + 1, 135 - h / 2, 3, h); });
  const e = extOf(name);
  return { kind: 'sound', blob: blob.type ? blob : new Blob([blob], { type: TYPES[e] || 'audio/mpeg' }), dur: Math.round(buf.duration * 100) / 100, thumb: c.toDataURL('image/png'), ...(['ogg', 'oga', 'opus', 'flac', 'webm'].includes(e) ? { note: 'Some iPhones and older Safari versions can\'t play this kind. MP3, WAV and M4A play everywhere.' } : {}) };
}
/* The picture a model wears: from inside its file or dropped with it, as PNG, JPEG or WebP and no larger than a page needs. */
async function skin(name, inside, near, used) {
  const stem = (n) => n.toLowerCase().replace(/\.[^.]+$/, ''), f = near.get(name.toLowerCase()) || [...near.values()].find((x) => stem(x.name) === stem(name) && kindOf(x.name, x.type) === 'picture');
  if (!inside && !f) return null; if (f) used.add(f);
  const b = inside || new Uint8Array(await f.arrayBuffer()), known = b[0] === 0x89 || (b[0] === 0xff && b[1] === 0xd8) || (b[8] === 87 && b[9] === 69), n = inside ? name : f.name;
  if (known && b.length < 1.5 * MB) return b;
  try {
    const it = await picture(new Blob([b], known ? { type: b[0] === 0x89 ? 'image/png' : b[0] === 0xff ? 'image/jpeg' : 'image/webp' } : {}), n), im = new Image(); im.src = it.thumb; await once(im, 'load');
    const k = Math.min(1, 2048 / Math.max(im.naturalWidth, im.naturalHeight)), c = canvas(im.naturalWidth * k, im.naturalHeight * k); c.getContext('2d').drawImage(im, 0, 0, c.width, c.height);
    return new Uint8Array(await (await toBlob(c, it.clear ? 'image/png' : 'image/jpeg', 0.9)).arrayBuffer());
  } catch { return known ? b : null; }
}
/* A model's picture for its card, and for phones that can't run the page: drawn face by face, the far ones first. */
async function modelThumb(tris, materials) {
  if (!tris?.length) return '';
  const c = canvas(960, 640), x = c.getContext('2d'), tint = await Promise.all(materials.map(async (m) => {
    const base = m.color.slice(0, 3).map((v) => (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055)); if (!m.picture) return () => base;
    try { const im = new Image(); im.src = URL.createObjectURL(new Blob([m.picture.bytes], { type: m.picture.type })); await once(im, 'load'); const t = canvas(Math.min(256, im.naturalWidth), Math.min(256, im.naturalHeight)), g = t.getContext('2d', { willReadFrequently: true }); g.drawImage(im, 0, 0, t.width, t.height); URL.revokeObjectURL(im.src); const d = g.getImageData(0, 0, t.width, t.height).data, wrap = (v, n) => Math.min(n - 1, Math.floor((v - Math.floor(v)) * n)); return (uv) => { if (!uv) return base; const o = (wrap(uv[1], t.height) * t.width + wrap(uv[0], t.width)) * 4; return [0, 1, 2].map((k) => (d[o + k] / 255) * base[k]); }; } catch { return () => base; }
  }));
  const ya = 0.6, pi = 0.35, see = ([a, b, d]) => { const u = a * Math.cos(ya) - d * Math.sin(ya), w = a * Math.sin(ya) + d * Math.cos(ya); return [u, b * Math.cos(pi) - w * Math.sin(pi), b * Math.sin(pi) + w * Math.cos(pi)]; };
  const list = tris.map(([a, b, d, m, uv]) => { const A = see(a), B = see(b), C = see(d); return { A, B, C, m, uv, z: A[2] + B[2] + C[2] }; }).sort((a, b) => a.z - b.z), lo = [Infinity, Infinity], hi = [-Infinity, -Infinity];
  for (const { A, B, C } of list) for (const p of [A, B, C]) for (const k of [0, 1]) { if (p[k] < lo[k]) lo[k] = p[k]; if (p[k] > hi[k]) hi[k] = p[k]; }
  const s = Math.min(860 / (hi[0] - lo[0] || 1), 560 / (hi[1] - lo[1] || 1)), px = (p) => [480 + (p[0] - (lo[0] + hi[0]) / 2) * s, 320 - (p[1] - (lo[1] + hi[1]) / 2) * s];
  x.fillStyle = '#20252e'; x.fillRect(0, 0, 960, 640); x.lineWidth = 0.7; x.lineJoin = 'round';
  for (const { A, B, C, m, uv } of list) {
    const u = [B[0] - A[0], B[1] - A[1], B[2] - A[2]], v = [C[0] - A[0], C[1] - A[1], C[2] - A[2]], n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], l = Math.hypot(...n) || 1, k = 0.42 + 0.58 * Math.abs((n[0] * -0.35 + n[1] * 0.6 + n[2] * 0.72) / l), rgb = (tint[m]?.(uv) || [0.78, 0.8, 0.84]).map((y) => Math.round(255 * y * k));
    x.fillStyle = x.strokeStyle = `rgb(${rgb})`; const [a, b, d] = [px(A), px(B), px(C)]; x.beginPath(); x.moveTo(...a); x.lineTo(...b); x.lineTo(...d); x.closePath(); x.fill(); x.stroke();
  }
  return c.toDataURL('image/jpeg', 0.85);
}
const thumbOf = async (get) => { try { const f = get(); return f ? await modelThumb(f.tris, f.materials) : ''; } catch { return ''; } }; // a card without a picture is no reason to refuse a model
function objFaces(text) {
  const v = [], tris = [], names = []; let m = -1; const COLORS = [[0.72, 0.5, 0.33], [0.55, 0.6, 0.68], [0.8, 0.68, 0.35], [0.45, 0.62, 0.5], [0.7, 0.42, 0.42]];
  for (const l of text.split('\n')) { const p = l.split(' '); if (p[0] === 'v') v.push([+p[1], +p[2], +p[3]]); else if (p[0] === 'usemtl') { m = names.indexOf(p[1]); if (m < 0) m = names.push(p[1]) - 1; } else if (p[0] === 'f') { const c = p.slice(1).map((q) => { const i = parseInt(q, 10); return v[i < 0 ? v.length + i : i - 1]; }); for (let k = 2; k < c.length; k++) if (c[0] && c[k - 1] && c[k]) tris.push([c[0], c[k - 1], c[k], m, null]); } if (tris.length > 200000) return null; }
  return { tris, materials: names.map((_, i) => ({ color: [...COLORS[i % 5].map((x) => x ** 2.2), 1] })) };
}
async function model(blob, name, beside) {
  if (extOf(name) === 'obj') {
    const text = (await blob.text()).split('\n').filter((l) => /^(v|f|usemtl)\s/.test(l)).map((l) => l.trim().replace(/\s+/g, ' ')).join('\n');
    if (!/^f /m.test(text)) throw new Error('This OBJ file has no surfaces in it.');
    return { kind: 'model', text, blob: new Blob([text], { type: 'text/plain' }), thumb: await thumbOf(() => objFaces(text)) };
  }
  const near = new Map();
  for (const f of beside) near.set(f.name.toLowerCase(), f);
  const bytes = new Uint8Array(await blob.arrayBuffer()), used = new Set(), read = new Map();
  // the files a .gltf names are read ahead, since packing doesn't wait
  if (extOf(name) === 'gltf') { let j = {}; try { j = JSON.parse(new TextDecoder().decode(bytes)); } catch {} for (const x of [...(j.buffers || []), ...(j.images || [])]) if (x.uri && !/^data:/.test(x.uri)) { const k = decodeURIComponent(x.uri).replace(/^.*\//, '').toLowerCase(), f = near.get(k); if (f) { used.add(f); read.set(k, new Uint8Array(await f.arrayBuffer())); } } }
  let m, body = bytes, left = [];
  if (MESH.includes(extOf(name))) try { ({ glb: body, notes: left } = await readMesh(bytes, extOf(name), { picture: (n, inside) => skin(n, inside, near, used) })); } catch (e) { throw new Error(`This model can't be read: ${e.message}.`); }
  try { m = packGltfBytes(body, (p) => { const b = read.get(p.replace(/^.*\//, '').toLowerCase()); if (!b) throw new Error(`it also needs ${p.replace(/^.*\//, '')}. Drop them together, or export one GLB file`); return b; }); } catch (e) { throw new Error(`This model can't be read: ${e.message}.`); }
  return { kind: 'model', ...(MESH.includes(extOf(name)) ? { ext: 'glb' } : {}), url: m.data, blob: new Blob([m.data]), triangles: m.triangles, used, thumb: await thumbOf(() => faces(Uint8Array.from(atob(m.data.slice(m.data.indexOf(',') + 1)), (c) => c.charCodeAt(0)))), ...(left.length + m.notes.length ? { note: `Left out: ${[...left, ...m.notes].join('; ')}.` } : m.triangles > 150000 ? { note: `${m.triangles.toLocaleString('en-US')} triangles: it may turn slowly on some computers.` } : {}) };
}
/* Working pages: each .html file, or each folder with an index.html, with the styles, scripts and pictures dropped with it.
 * Gives [{ item, name }] and the files they used. */
export async function readPages(htmls, all) {
  const dir = (p) => p.split('/').slice(0, -1).join('/'), homes = htmls.filter((f) => /^index\.html?$/i.test(f.name) && pathOf(f).includes('/')).map((f) => dir(pathOf(f))).sort((a, b) => a.length - b.length);
  const tops = homes.filter((d, i) => !homes.slice(0, i).some((x) => d.startsWith(`${x}/`))), under = (p, d) => p.startsWith(`${d}/`);
  const list = htmls.filter((f) => { const p = pathOf(f), d = tops.find((x) => under(p, x)); return !d || (dir(p) === d && /^index\.html?$/i.test(f.name)); });
  const bytes = new Map(), used = new Set(htmls.filter((f) => !list.includes(f)));
  for (const f of [...all, ...htmls]) if (f.size < 60 * MB) bytes.set(pathOf(f), { f, bytes: new Uint8Array(await f.arrayBuffer()), type: f.type });
  const get = (p) => { const near = p.replace(/^.*\//, ''), x = bytes.get(p) || (() => { const l = [...bytes.values()].filter((y) => pathOf(y.f) === y.f.name && y.f.name === near); return l.length === 1 ? l[0] : null; })(); if (x) used.add(x.f); return x || null; };
  const own = new Map(); for (const f of list) own.set(f, { f, bytes: new Uint8Array(await f.arrayBuffer()), type: f.type }); // two loose files can have one name
  const out = list.map((f) => {
    const { html, missing, remote, left } = packPage(pathOf(f), (p) => (p === pathOf(f) ? own.get(f) : get(p)), [...bytes.keys()].filter((p) => p.includes('/'))), up = dir(pathOf(f)).split('/').filter((x) => !/^(dist|build|out|public|www|html)$/i.test(x)), says = [];
    if (missing.length) says.push(`It uses ${missing.length === 1 ? 'a file' : `${missing.length} files`} you didn't drop (${missing.slice(0, 3).map((x) => x.replace(/^.*\//, '')).join(', ')}${missing.length > 3 ? '…' : ''}). Drop its whole folder.`);
    if (left.length) says.push(`${left.length === 1 ? 'One file was' : `${left.length} files were`} left out, because the folder is over 90 MB.`);
    if (remote.length) says.push(`It loads parts from ${remote.slice(0, 2).join(' and ')}${remote.length > 2 ? ` and ${remote.length - 2} more` : ''}, so people need to be online to see it right.`);
    return { name: /^index\.html?$/i.test(f.name) && up.length ? `${up.at(-1)}.html` : f.name, item: { kind: 'page', ext: 'html', blob: new Blob([html], { type: 'text/html' }), thumb: '', ...(says.length ? { note: says.join(' ') } : {}) } };
  });
  for (const f of all) if (tops.some((d) => under(pathOf(f), d))) used.add(f); // the rest of a page's folder is its own business
  return { out, used };
}
export { isPage };
export const isText = (f) => TEXT.includes(extOf(f.name));
/** The animations in an Aseprite file, or none when it is one picture. A file on its own gives one for each of its tags. */
export const readSprites = async (file, alone) => (/\.(ase|aseprite)$/i.test(file.name) ? artFrames(new Uint8Array(await file.arrayBuffer()), alone) : []);
/** One dropped file as an item, or an error in plain words. */
export async function readItem(file, beside = [], sheet = '') {
  if (TEXT.includes(extOf(file.name))) { const { html, note } = await readText(new Uint8Array(await file.arrayBuffer()), file.name); return { kind: 'page', ext: 'html', paper: true, blob: new Blob([html], { type: 'text/html' }), thumb: '', ...(note ? { note } : {}) }; }
  const kind = kindOf(file.name, file.type), how = howToExport(file.name);
  if (!kind || (how && kind !== 'picture')) throw new Error(how ? `A browser can't show .${extOf(file.name)} files. ${how}.` : `A review can't show .${extOf(file.name) || 'this kind of'} files. Pictures, clips, sounds, 3D models (GLB, glTF, FBX, OBJ, STL, PLY), texts (Word, Excel, Markdown, TXT, CSV) and web pages (HTML) work.`);
  const typed = file.type || !TYPES[extOf(file.name)] ? file : new Blob([file], { type: TYPES[extOf(file.name)] });
  if (kind === 'page') return { kind, ext: 'html', blob: typed, thumb: '' };
  return kind === 'picture' ? picture(typed, file.name, sheet) : kind === 'clip' ? clip(typed, file.name) : kind === 'sound' ? sound(typed, file.name) : model(file, file.name, beside);
}

/** What is inside each .zip of a list, in its place: { files, no } with the ones that could not be opened. */
export async function opened(list) {
  const files = [], no = [];
  for (const f of list) if (extOf(f.name) !== 'zip') files.push(f); else try {
    const top = f.name.replace(/\.zip$/i, '');
    for (const x of await unzip(new Uint8Array(await f.arrayBuffer()))) { const y = new File([x.bytes], x.path.split('/').pop(), { type: TYPES[extOf(x.path)] || '', lastModified: f.lastModified }); y.rel = `${top}/${x.path}`; files.push(y); }
  } catch (e) { no.push({ name: f.name, why: e.message }); }
  return { files, no };
}
/** Cameras write each photo twice, raw and JPEG: the JPEG is enough to choose from. */
export function onePerPhoto(list) {
  const bare = (f) => pathOf(f).replace(/\.[^./]+$/, '').toLowerCase(), have = new Set(list.filter((f) => /\.(jpe?g|heic)$/i.test(f.name)).map(bare));
  return list.filter((f) => !(RAW.includes(extOf(f.name)) && have.has(bare(f))));
}
/** The files of a drop, folders opened: each has its path in `rel`. Call it in the drop itself, before anything waits. */
export function dropped(dt) {
  const plain = [...dt.files], entries = [...(dt.items || [])].filter((i) => i.kind === 'file').map((i) => i.webkitGetAsEntry?.()).filter(Boolean);
  if (!entries.some((e) => e.isDirectory)) return Promise.resolve(plain);
  const out = [], walk = async (e) => {
    if (e.name.startsWith('.') || /^(thumbs\.db|desktop\.ini|__MACOSX)$/i.test(e.name) || out.length > 3000) return;
    if (e.isFile) { try { const f = await new Promise((ok, no) => e.file(ok, no)); f.rel = e.fullPath.replace(/^\//, ''); out.push(f); } catch {} return; }
    const r = e.createReader();
    for (;;) { const some = await new Promise((ok) => r.readEntries(ok, () => ok([]))); if (!some.length) break; for (const x of some) await walk(x); } // it hands them out a hundred at a time
  };
  return (async () => { for (const e of entries) await walk(e); return out; })();
}
export const pathOf = (f) => f.rel || f.webkitRelativePath || f.name;
/** A short number for what is in a file: two files with the same bytes have the same one. */
export async function sumOf(blob) { const b = new Uint8Array(await blob.arrayBuffer()); let a = 2166136261, c = 5381; for (let i = 0; i < b.length; i++) { a = Math.imul(a ^ b[i], 16777619); c = (Math.imul(c, 33) + b[i]) | 0; } return `${b.length}-${(a >>> 0).toString(36)}-${(c >>> 0).toString(36)}`; }

/* ---------- the draft: kept in this browser, so a closed tab loses nothing ---------- */
const db = () => new Promise((ok, no) => { const r = indexedDB.open('betterartifacts-maker', 1); r.onupgradeneeded = () => r.result.createObjectStore('draft'); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
const run = async (mode, fn) => { const d = await db(); try { return await new Promise((ok, no) => { const t = d.transaction('draft', mode), r = fn(t.objectStore('draft')); t.oncomplete = () => ok(r?.result); t.onerror = () => no(t.error); t.onabort = () => no(t.error); }); } finally { d.close(); } };
// Safari's private windows can't keep a Blob, so the bytes are kept instead.
const blobs = async (v, from, to) => { if (from(v)) return to(v); if (Array.isArray(v)) return Promise.all(v.map((x) => blobs(x, from, to))); if (v && typeof v === 'object' && Object.getPrototypeOf(v) === Object.prototype) return Object.fromEntries(await Promise.all(Object.entries(v).map(async ([k, x]) => [k, await blobs(x, from, to)]))); return v; };
export const draft = {
  save: async (v) => { try { const flat = await blobs(v, (x) => x instanceof Blob, async (b) => ({ bytes: await b.arrayBuffer(), of: b.type })); await run('readwrite', (s) => s.put(flat, 'now')); } catch {} },
  load: async () => { try { return await blobs(await run('readonly', (s) => s.get('now')), (x) => x?.bytes instanceof ArrayBuffer, (x) => new Blob([x.bytes], { type: x.of })); } catch { return null; } },
  drop: () => run('readwrite', (s) => s.delete('now')).catch(() => {}),
};

/* ---------- the pages made here: kept in this browser, so the feedback finds its page by itself ---------- */
const MADE = 20, ROOM = 300e6; // the newest twenty, and no more than about 300 MB of them
export const madeKey = (review, round) => `${review}/${round || 1}`;
export const shelf = {
  list: async () => { try { return (await run('readonly', (s) => s.get('made'))) || []; } catch { return []; } },
  put: async (about, blob) => {
    try {
      if (blob.size > ROOM / 2) return;
      const bytes = await blob.arrayBuffer(), old = await shelf.list(), was = old.find((x) => x.key === about.key);
      await run('readwrite', (s) => s.put(bytes, `made:${about.key}`));
      const all = [{ who: was?.who || 0, ...about, size: blob.size }, ...old.filter((x) => x.key !== about.key)];
      let sum = 0; const keep = all.filter((x, i) => { sum += x.size; return i === 0 || (i < MADE && sum <= ROOM); });
      await run('readwrite', (s) => { for (const x of all) if (!keep.includes(x)) { s.delete(`made:${x.key}`); s.delete(`said:${x.key}`); } return s.put(keep, 'made'); });
    } catch {}
  },
  /** The page as text and the feedback it got so far, or null. */
  get: async (key) => { try { const b = await run('readonly', (s) => s.get(`made:${key}`)); return b ? { html: new TextDecoder().decode(b), docs: (await run('readonly', (s) => s.get(`said:${key}`))) || [] } : null; } catch { return null; } },
  say: async (key, docs) => { try { const all = await shelf.list(), x = all.find((y) => y.key === key); if (!x) return; x.who = docs.length; await run('readwrite', (s) => { s.put(docs, `said:${key}`); return s.put(all, 'made'); }); } catch {} },
  drop: async (key) => { try { const all = await shelf.list(); await run('readwrite', (s) => { s.delete(`made:${key}`); s.delete(`said:${key}`); return s.put(all.filter((x) => x.key !== key), 'made'); }); } catch {} },
};
