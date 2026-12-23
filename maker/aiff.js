// AIFF, what Logic and Pro Tools save, as the same samples in a WAV, which every browser plays.
export function aiffToWav(b) {
  const d = new DataView(b.buffer, b.byteOffset, b.byteLength), tag = (o) => String.fromCharCode(b[o], b[o + 1], b[o + 2], b[o + 3]), bad = (why) => { throw new Error(`This AIFF file can't be read: ${why}. Export it as WAV.`); };
  if (b.length < 30 || tag(0) !== 'FORM' || !/^AIF[FC]$/.test(tag(8))) bad('it is not an AIFF file');
  let ch = 0, bits = 0, rate = 0, kind = 'NONE', data = null;
  for (let o = 12; o + 8 <= b.length;) {
    const id = tag(o), n = d.getUint32(o + 4), at = o + 8;
    if (id === 'COMM') { ch = d.getUint16(at); bits = d.getUint16(at + 6); const e = d.getUint16(at + 8) & 0x7fff; rate = Math.round((d.getUint32(at + 10) * 2 ** 32 + d.getUint32(at + 14)) * 2 ** (e - 16383 - 63)); if (tag(8) === 'AIFC') kind = tag(at + 18); }
    if (id === 'SSND') { const from = at + 8 + d.getUint32(at); data = b.subarray(from, Math.min(b.length, at + n)); }
    o = at + n + (n & 1);
  }
  const float = /^fl32$/i.test(kind), size = float ? 4 : Math.ceil(bits / 8); if (!ch || !rate || !data) bad('its sound is missing');
  if (!(['NONE', 'twos', 'sowt', 'in24', 'in32'].includes(kind) && size >= 1 && size <= 4) && !float) bad(`it is packed as ${kind.trim()}`);
  const len = data.length - (data.length % (size * ch)), out = new Uint8Array(44 + len), w = new DataView(out.buffer), put = (o, s) => { for (let i = 0; i < 4; i++) out[o + i] = s.charCodeAt(i); };
  put(0, 'RIFF'); w.setUint32(4, 36 + len, true); put(8, 'WAVE'); put(12, 'fmt '); w.setUint32(16, 16, true); w.setUint16(20, float ? 3 : 1, true); w.setUint16(22, ch, true); w.setUint32(24, rate, true); w.setUint32(28, rate * ch * size, true); w.setUint16(32, ch * size, true); w.setUint16(34, size * 8, true); put(36, 'data'); w.setUint32(40, len, true);
  if (size === 1) for (let i = 0; i < len; i++) out[44 + i] = data[i] ^ 0x80; // a WAV counts bytes from the bottom, an AIFF from the middle
  else if (kind === 'sowt') out.set(data.subarray(0, len), 44); else for (let i = 0; i < len; i += size) for (let k = 0; k < size; k++) out[44 + i + k] = data[i + size - 1 - k];
  return out;
}
