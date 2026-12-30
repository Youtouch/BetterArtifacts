/* The link between a page in the review window and the editor (link.py on the other side).
   Out: a line in the console, which an editor's browser hands on; where those don't arrive, the page's own address.
   In: the editor runs RKLink.got({ is: "...", ... }) in the page. */
(function () {
  'use strict';
  const PIECE = 12000, SHORT = 1500; // letters in one console line, and in one address
  let seq = 0, byHash = false, waiting = 0, count = 0, handlers = {};
  const queue = [];
  const L = window.RKLink = {
    heard: false,
    slow: () => byHash, // one small piece at a time: leave out what can be left out
    on(h) { handlers = Object.assign(handlers, h); },
    got(m) {
      L.heard = true;
      if (m && m.is === 'ack') { if (m.n === waiting) { waiting = 0; next(); } return; }
      if (m && m.is === 'console') { // it does hear the console, it was only slow to answer: a big project opens slowly
        byHash = false; waiting = 0;
        while (queue.length) console.log(queue.shift());
        return;
      }
      const f = handlers[m && m.is]; if (f) f(m);
    },
    tell(kind, more) {
      const id = ++seq, size = byHash ? SHORT : PIECE;
      const body = JSON.stringify(Object.assign({ is: kind }, more)).replace(/[\u007f-\uffff]/g, (c) => '\\u' + ('000' + c.charCodeAt(0).toString(16)).slice(-4));
      const n = Math.max(1, Math.ceil(body.length / size));
      for (let i = 0; i < n; i++) send('RKW ' + id + ' ' + i + ' ' + n + ' ' + body.slice(i * size, (i + 1) * size));
    },
    // Says hello until the editor answers: by the console first, by the address after that.
    start(hello, silent) {
      const say = () => L.tell('hello', Object.assign({ agent: navigator.userAgent }, hello));
      say();
      setTimeout(() => { if (!L.heard) { byHash = true; say(); } }, 2500);
      setTimeout(() => { if (!L.heard && silent) silent(); }, 9000);
    },
  };
  function send(line) { if (byHash) { queue.push(line); next(); } else console.log(line); }
  function next() { // one address at a time: the editor answers each before the next goes
    if (waiting || !queue.length) return;
    waiting = ++count;
    location.replace('#rkw=' + waiting + '=' + encodeURIComponent(queue.shift()));
  }
})();
