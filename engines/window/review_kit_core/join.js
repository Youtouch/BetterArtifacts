/* The other end of a live review for someone without the engine: a web browser that opened the address of a colleague's editor.
   Everything about the review comes over one connection, encrypted with the key in the address (the part after #, which a
   browser never sends). live.py is the end in the editor. The page it was opened from holds nothing but this. */
(function () {
  'use strict';
  /* ---------- SHAKE-256 (FIPS 202): the one thing both ends need. A page without https has no built-in one ---------- */
  const RC = [], ROT = new Uint8Array(24), PI = new Uint8Array(24);
  (function () {
    let x = 1, y = 0;
    for (let t = 0; t < 24; t++) { PI[t] = y + 5 * ((2 * x + 3 * y) % 5); ROT[t] = ((t + 1) * (t + 2) / 2) % 64; const n = y; y = (2 * x + 3 * y) % 5; x = n; }
    let r = 1;
    const bit = () => { const b = r & 1; r = r & 128 ? (r << 1) ^ 0x171 : r << 1; return b; };
    for (let i = 0; i < 24; i++) { let lo = 0, hi = 0; for (let j = 0; j < 7; j++) { const at = (1 << j) - 1; if (bit()) { if (at < 32) lo |= 1 << at; else hi |= 1 << (at - 32); } } RC.push(lo, hi); }
  })();
  const C = new Int32Array(10), T = new Int32Array(10);
  function keccak(s) {
    for (let n = 0; n < 24; n++) {
      for (let x = 0; x < 10; x++) C[x] = s[x] ^ s[x + 10] ^ s[x + 20] ^ s[x + 30] ^ s[x + 40];
      for (let x = 0; x < 5; x++) {
        const a = ((x + 1) % 5) * 2, b = ((x + 4) % 5) * 2, lo = C[b] ^ (C[a] << 1 | C[a + 1] >>> 31), hi = C[b + 1] ^ (C[a + 1] << 1 | C[a] >>> 31);
        for (let y = 0; y < 50; y += 10) { s[x * 2 + y] ^= lo; s[x * 2 + 1 + y] ^= hi; }
      }
      let lo = s[2], hi = s[3];
      for (let t = 0; t < 24; t++) {
        const at = PI[t] * 2, keepLo = s[at], keepHi = s[at + 1], by = ROT[t], k = by & 31;
        const a = by < 32 ? lo : hi, b = by < 32 ? hi : lo;
        s[at] = k ? a << k | b >>> (32 - k) : a; s[at + 1] = k ? b << k | a >>> (32 - k) : b;
        lo = keepLo; hi = keepHi;
      }
      for (let y = 0; y < 50; y += 10) {
        for (let x = 0; x < 10; x++) T[x] = s[y + x];
        for (let x = 0; x < 10; x++) s[y + x] = T[x] ^ (~T[(x + 2) % 10] & T[(x + 4) % 10]);
      }
      s[0] ^= RC[n * 2]; s[1] ^= RC[n * 2 + 1];
    }
  }
  const RATE = 136;
  function shake(parts, size) {
    const s = new Int32Array(50), raw = new Uint8Array(s.buffer), out = new Uint8Array(size); // the bytes of a word lie low to high in every browser there is
    let at = 0;
    for (const p of parts) for (let i = 0; i < p.length; i++) { raw[at++] ^= p[i]; if (at === RATE) { keccak(s); at = 0; } }
    raw[at] ^= 0x1f; raw[RATE - 1] ^= 0x80;
    for (let i = 0; i < size; i += RATE) { keccak(s); out.set(raw.subarray(0, Math.min(RATE, size - i)), i); }
    return out;
  }

  /* ---------- the code and the connection ---------- */
  const text = new TextEncoder(), words = new TextDecoder();
  const u32 = (n) => new Uint8Array([n >>> 24, n >>> 16, n >>> 8, n]), u64 = (n) => join([u32(Math.floor(n / 4294967296)), u32(n >>> 0)]);
  function join(list) { const out = new Uint8Array(list.reduce((n, x) => n + x.length, 0)); let at = 0; for (const x of list) { out.set(x, at); at += x.length; } return out; }
  function readCode(code) {
    const m = /^RKU-([\w-]{20,200})$/.exec(String(code || '').replace(/\s+/g, ''));
    if (!m) return null;
    try { const raw = Uint8Array.from(atob(m[1].replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0)); return (raw[0] === 1 || raw[0] === 2) && raw.length >= 25 ? { key: raw.slice(3, 19) } : null; } catch (e) { return null; }
  }
  const HELLO = text.encode('RKLIVE2\n'), FRAME = 4 * 1024 * 1024, PIECE = 256 * 1024;

  /** One end of the connection. on: { up(), message(m), file(name, bytes, last), down() }. hosting: the other end, for the
      version to try in a browser, where a page plays the editor's part. */
  function Line(socket, key, on, hosting) {
    const mine = crypto.getRandomValues(new Uint8Array(16));
    let got = new Uint8Array(0), lock = null, unlock = null, sent = 0, taken = 0, open = true;
    const line = {
      heard: Date.now(),
      send(m) { pack(join([new Uint8Array(1), text.encode(JSON.stringify(m).replace(/[\u007f-\uffff]/g, (c) => '\\u' + ('000' + c.charCodeAt(0).toString(16)).slice(-4)))])); },
      sendFile(name, bytes) {
        for (let at = 0; at === 0 || at < bytes.length; at += PIECE) {
          const label = text.encode(JSON.stringify([name, at + PIECE >= bytes.length]));
          pack(join([new Uint8Array([1, label.length >> 8, label.length]), label, bytes.subarray(at, at + PIECE)]));
        }
      },
      close() { if (!open) return; open = false; try { socket.close(); } catch (e) { /* gone already */ } on.down(); },
    };
    const mix = (k, n, data) => { const s = shake([k.subarray(0, 32), u64(n)], data.length); for (let i = 0; i < s.length; i++) s[i] ^= data[i]; return s; };
    const sign = (k, n, data) => shake([k.subarray(32), u64(n), data], 16);
    function pack(plain) {
      if (!open || !lock || plain.length > FRAME) return;
      const body = mix(lock, sent, plain);
      socket.send(join([u32(body.length), sign(lock, sent, body), body])); sent++;
    }
    function read() {
      if (!lock) {
        if (got.length < 24) return;
        if (HELLO.some((b, i) => got[i] !== b)) return line.close();
        const theirs = got.slice(8, 24), both = [text.encode('BetterArtifacts live 2'), key].concat(hosting ? [theirs, mine] : [mine, theirs]);
        const guest = shake(both.concat(text.encode('guest')), 64), host = shake(both.concat(text.encode('host')), 64);
        lock = hosting ? host : guest; unlock = hosting ? guest : host;
        got = got.slice(24); on.up();
      }
      let at = 0;
      while (open && got.length - at >= 20) {
        const size = new DataView(got.buffer, got.byteOffset + at).getUint32(0);
        if (size < 1 || size > FRAME) return line.close();
        if (got.length - at < 20 + size) break;
        const body = got.subarray(at + 20, at + 20 + size), good = sign(unlock, taken, body);
        let wrong = 0; for (let i = 0; i < 16; i++) wrong |= good[i] ^ got[at + 4 + i];
        if (wrong) return line.close();
        const plain = mix(unlock, taken, body); taken++; at += 20 + size;
        if (plain[0] === 0) { const m = JSON.parse(words.decode(plain.subarray(1))); if (m && m.k !== 'here') on.message(m); } else {
          const n = plain[1] << 8 | plain[2], label = JSON.parse(words.decode(plain.subarray(3, 3 + n)));
          on.file(String(label[0]), plain.slice(3 + n), !!label[1]);
        }
      }
      if (at) got = got.slice(at);
    }
    socket.binaryType = 'arraybuffer';
    socket.onopen = () => socket.send(join([HELLO, mine]));
    let waits = []; // pieces of a message that isn't whole yet, joined only when it can be
    socket.onmessage = (e) => {
      line.heard = Date.now();
      waits.push(new Uint8Array(e.data));
      const have = got.length + waits.reduce((n, x) => n + x.length, 0);
      if (lock && have >= 4) { const head = got.length >= 4 ? got : join([got].concat(waits)); if (have < 20 + new DataView(head.buffer, head.byteOffset).getUint32(0)) return; }
      got = join([got].concat(waits)); waits = [];
      try { read(); } catch (x) { console.warn('live review', x); line.close(); }
    };
    socket.onclose = () => line.close();
    return line;
  }

  /* ---------- the review: what an editor does for its page, as far as a browser can ---------- */
  /** ui: { show(html), say(message to the page), over(why), save(name, base64) }. Returns { page(message from the page), leave() }. */
  function Guest(line, name, ui) {
    const parts = new Map();
    let host = '', due = new Map(), n = 0, up = false, ended = false;
    const greet = () => { ui.say({ is: 'live', do: 'join', id: 0, hosting: false }); line.send({ k: 'fresh' }); };
    const beat = setInterval(() => { if (up && Date.now() - line.heard < 15000) ui.say({ is: 'beat' }); }, 2000);
    const alive = setInterval(() => line.send({ k: 'here' }), 5000);
    function end(why) { if (ended) return; ended = true; clearInterval(beat); clearInterval(alive); line.close(); if (up) { ui.say({ is: 'live', do: 'gone', id: 0 }); ui.say({ is: 'people', names: [], open: false }); } ui.over(why, up); }
    const picture = (bytes) => URL.createObjectURL(new Blob([bytes], { type: bytes[0] === 0xff ? 'image/jpeg' : 'image/png' }));
    const sounds = new Map(), here = new Map(); // recordings for other values, and pictures of shots that came: a page that is made anew gets them again
    return {
      up() { line.send({ k: 'hi', name, web: true }); },
      message(m) {
        if (m.k === 'hi') host = String(m.name);
        else if (m.k === 'no') end(String(m.why));
        else if (m.k === 'bye') end(host + ' ended the live review.');
        else if (m.k === 'again') { if (up) greet(); } else if (m.k === 'page') { if (up) ui.say({ is: 'live', do: 'got', id: 0, s: m.s }); } else if (m.k === 'print') ui.say({ is: 'forget' });
        else if (m.k === 'say') ui.say({ is: 'say', text: String(m.text) });
      },
      file(what, bytes, last) {
        const have = parts.get(what) || []; have.push(bytes); parts.set(what, have);
        if (!last) return;
        parts.delete(what); const all = join(have);
        if (what === 'html') {
          new Response(new Response(all).body.pipeThrough(new DecompressionStream('deflate'))).text().then((html) => { up = false; due.clear(); ui.show(html, host); }, () => end('The review did not arrive whole. Join again.'));
        } else if (what.indexOf('shot:') === 0) {
          const x = due.get(+what.slice(5)); if (!x) return;
          due.delete(+what.slice(5)); ui.say({ is: 'shot', option: x.option, vals: x.vals, camera: x.camera, frame: x.frame, src: picture(all) });
        } else if (what.indexOf('heard:') === 0) { // a sound with values that somebody tries, as an address with all of it inside
          let text = ''; for (let i = 0; i < all.length; i += 8192) text += String.fromCharCode.apply(null, all.subarray(i, i + 8192));
          const m = { is: 'heard', key: what.slice(6), name: 'values-' + (sounds.size + 1), data: 'data:audio/wav;base64,' + btoa(text) }; sounds.set(m.key, m); if (up) ui.say(m);
        } else if (what.indexOf('game:') === 0) { const src = what.slice(5), url = picture(all); if (here.has(src)) URL.revokeObjectURL(here.get(src)); here.set(src, url); if (up) ui.say({ is: 'arrived', src, url }); }
      },
      down() { end(host ? 'The connection to ' + host + ' was lost.' : 'Nobody answered. Is the review still open in RK-ENGINE, and is this the newest link?'); },
      page(m) {
        if (m.is === 'hello') {
          up = true; ui.say({ is: 'ready', text: 'Pictures from ' + host + '\'s RK-ENGINE' });
          here.forEach((url, src) => ui.say({ is: 'arrived', src, url })); sounds.forEach((m) => ui.say(m));
          if (ended) return; greet(); ui.say({ is: 'people', names: [host], open: false });
        } else if (m.is === 'live') line.send({ k: 'page', s: m.s });
        else if (m.is === 'shoot') {
          due = new Map((m.shots || []).map((x) => [++n, x]));
          line.send({ k: 'shoot', film: !!m.film, shots: Array.from(due, ([i, x]) => ({ n: i, values: x.values, camera: x.camera, frame: x.frame })) });
        } else if (m.is === 'sent') {
          if (ended) return ui.say({ is: 'say', text: host + ' isn\'t connected any more. Download your feedback under Send, and send them the file.', ms: 12000 });
          line.sendFile('sent', text.encode(JSON.stringify(m.doc))); ui.say({ is: 'say', text: 'Sent to ' + host + '. It\'s in their project now.', ms: 9000 });
        } else if (m.is === 'save') ui.save(m.name, m.data); else if (m.is === 'leave') end('You left the live review.');
      },
    };
  }
  window.RKJoin = { shake, readCode, Line, Guest };
})();
