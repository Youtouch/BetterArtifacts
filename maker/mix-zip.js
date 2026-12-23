// Stored ZIP records as in the review kit. Tracks are already encoded and stay byte-for-byte intact.
export function zipOf(files) {
  const T = (zipOf.t ||= Uint32Array.from({ length: 256 }, (_, n) => {
    for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1;
    return n >>> 0;
  }));
  const parts = [],
    dir = [],
    d = new Date(),
    time = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1),
    day = ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
  let at = 0;
  for (const { name, data } of files) {
    let crc = 0xffffffff;
    for (let i = 0; i < data.length; i++) crc = T[(crc ^ data[i]) & 255] ^ (crc >>> 8);
    crc = (crc ^ 0xffffffff) >>> 0;
    const nm = Uint8Array.from(unescape(encodeURIComponent(name)), (c) => c.charCodeAt(0));
    const rec = (central) => {
      const b = new Uint8Array((central ? 46 : 30) + nm.length),
        v = new DataView(b.buffer);
      let o = 0;
      const u4 = (x) => {
          v.setUint32(o, x, true);
          o += 4;
        },
        u2 = (x) => {
          v.setUint16(o, x, true);
          o += 2;
        };
      u4(central ? 0x02014b50 : 0x04034b50);
      if (central) u2(20);
      u2(20);
      u2(0x800);
      u2(0);
      u2(time);
      u2(day);
      u4(crc);
      u4(data.length);
      u4(data.length);
      u2(nm.length);
      u2(0);
      if (central) {
        u2(0);
        u2(0);
        u2(0);
        u4(0);
        u4(at);
      }
      b.set(nm, o);
      return b;
    };
    const head = rec(false);
    dir.push(rec(true));
    parts.push(head, data);
    at += head.length + data.length;
  }
  const size = dir.reduce((a, b) => a + b.length, 0),
    end = new Uint8Array(22),
    v = new DataView(end.buffer);
  v.setUint32(0, 0x06054b50, true);
  v.setUint16(8, files.length, true);
  v.setUint16(10, files.length, true);
  v.setUint32(12, size, true);
  v.setUint32(16, at, true);
  return new Blob([...parts, ...dir, end], { type: 'application/zip' });
}
