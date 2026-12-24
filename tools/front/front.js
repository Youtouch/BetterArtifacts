(function () {
  var $ = function (s, r) { return (r || document).querySelector(s); }, all = function (s, r) { return [].slice.call((r || document).querySelectorAll(s)); };
  var still = matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* the headline is two lines, as large as fits: fonts differ from one phone to the next */
  var head = $('.hero h1');
  function fit() { head.style.fontSize = ''; head.classList.add('fit'); var w = Math.max.apply(null, all('span', head).map(function (e) { return e.getBoundingClientRect().width; })), have = head.parentNode.getBoundingClientRect().width, now = parseFloat(getComputedStyle(head).fontSize); if (w > 0) head.style.fontSize = Math.max(24, Math.min(innerWidth > 860 ? 56 : 60, now * have / w * 0.995)) + 'px'; }
  if (head) { fit(); addEventListener('resize', fit); }

  /* a small review, right here: drag the line, tap to leave a note, pick one */
  // what is where in the picture, so a note knows what it is on, as it does on a real page
  var PARTS = [['the hero', 0.43, 0.765, 0.53, 0.985], ['the sword', 0.53, 0.81, 0.57, 0.985], ['the head', 0.44, 0.09, 0.505, 0.19], ['the crest', 0.505, 0.07, 0.575, 0.2], ['the neck', 0.48, 0.19, 0.555, 0.34], ['the chest', 0.455, 0.34, 0.555, 0.55], ['the sparks', 0.26, 0, 0.44, 0.185], ['the sparks', 0.575, 0, 0.74, 0.185], ['the left wing', 0.1, 0.035, 0.455, 0.54], ['the right wing', 0.555, 0.035, 0.9, 0.56], ['the tail', 0.18, 0.74, 0.8, 0.87], ['the tail', 0.35, 0.54, 0.66, 0.74], ['the falling stone', 0.93, 0.15, 0.99, 0.35], ['the pillars', 0, 0, 0.1, 0.8], ['the pillars', 0.88, 0.3, 1, 0.82], ['the floor', 0, 0.87, 1, 1]];
  var box = $('.try'), pic = $('.pic'), line = $('.pic input'), foot = $('.say1'), x = 50, notes = [], open = -1, picked = '', timer = 0;
  if (box) {
    var set = function (v) { x = Math.max(0, Math.min(100, v)); pic.style.setProperty('--x', x + '%'); line.value = Math.round(x); };
    var stop = function () { cancelAnimationFrame(timer); timer = 0; };
    var slide = function (to) { if (still) return set(to); var a = x, t0 = 0, go = function (t) { t0 = t0 || t; var k = Math.min(1, (t - t0) / 450); set(a + (to - a) * (1 - Math.pow(1 - k, 3))); if (k < 1) timer = requestAnimationFrame(go); }; timer = requestAnimationFrame(go); };
    var place = function (e) { // where in the picture itself: a phone shows a part of it
      var r = pic.getBoundingClientRect(), k = Math.max(r.width / 16, r.height / 9), w = 16 * k, h = 9 * k, a = parseFloat(getComputedStyle($('img', pic)).objectPosition) / 100;
      return { px: (e.clientX - r.left) / r.width, py: (e.clientY - r.top) / r.height, u: (e.clientX - r.left + (w - r.width) * a) / w, v: (e.clientY - r.top + (h - r.height) / 2) / h };
    };
    var part = function (p) { for (var i = 0; i < PARTS.length; i++) { var q = PARTS[i]; if (p.u >= q[1] && p.u <= q[3] && p.v >= q[2] && p.v <= q[4]) return q[0]; } return 'the background'; };
    var el = function (tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
    var put = function () { foot.replaceChildren.apply(foot, arguments); };
    var picks = function () {
      var d = el('div', 'picks'); ['Fire', 'Frost'].forEach(function (n) { var b = el('button', 'btn', 'Pick ' + n); b.type = 'button'; b.onclick = function () { picked = n; stop(); slide(n === 'Fire' ? 100 : 0); done(); }; d.append(b); }); return d;
    };
    var hint = function (html) { var p = el('p', 'hint'); p.innerHTML = html; return p; };
    var home = function () { open = -1; put(hint(notes.length ? '<b>Noted.</b> Tap something else, or pick one.' : '<b>Drag the line</b> to compare. <b>Tap anything</b> to leave a note. Then pick one.'), picks()); };
    var ask = function (n) {
      open = n.i; var q = el('div', 'quick'), say = function (t) { n.text = t; home(); };
      ['Love it', 'More sparks', 'Too bright'].forEach(function (t) { var b = el('button', '', t); b.type = 'button'; b.onclick = function () { say(t); }; q.append(b); });
      var f = el('form'), i = el('input'); i.placeholder = 'Or type it'; i.maxLength = 80; i.setAttribute('aria-label', 'Your note'); f.append(i); f.onsubmit = function (e) { e.preventDefault(); if (i.value.trim()) say(i.value.trim()); }; q.append(f);
      var p = el('p'); p.append('What about '); p.append(el('b', '', n.on)); p.append('?'); put(p, q);
    };
    var done = function () {
      var said = notes.filter(function (n) { return n.text; }), b = el('div', 'back'), p;
      all('.pin', pic).forEach(function (e, i) { if (!notes[i] || !notes[i].text) e.remove(); });
      notes = said; b.append(el('span', 'eyebrow', 'What comes back to whoever asked'));
      p = el('p'); p.append(el('b', '', picked), ' is the pick.'); b.append(p);
      said.forEach(function (n, i) { var q = el('p'); q.append(el('i', '', (i + 1) + '. On ' + n.on + ' (' + n.look + '): '), '\u201c' + n.text + '\u201d'); b.append(q); });
      if (!said.length) b.append(el('p', '', 'And every note, on the exact spot. Tap the picture to add one.'));
      var r = el('div', 'row'), a = el('a', 'btn main', 'Try a full page'), m = el('a', 'btn', 'Make your own'); a.href = box.dataset.full; m.href = 'make/index.html'; r.append(a, m); put(b, r);
    };
    var pin = function (p) {
      stop(); if (open >= 0 && notes[open] && !notes[open].text) { notes.splice(open, 1); all('.pin', pic)[open].remove(); }
      if (notes.length > 7) return;
      var e = el('span', 'pin', notes.length + 1), n = { i: notes.length, on: part(p), look: p.px * 100 < x ? 'Fire' : 'Frost', text: '' };
      e.style.left = p.px * 100 + '%'; e.style.top = p.py * 100 + '%'; pic.append(e); notes.push(n); ask(n);
    };
    var from = null, dragging = false;
    pic.addEventListener('pointerdown', function (e) { if (e.button) return; from = { x: e.clientX, y: e.clientY, at: place(e) }; dragging = !timer && !!e.target.closest('.bar1'); /* the line may sway under a finger that meant the picture */ stop(); if (dragging) e.preventDefault(); try { pic.setPointerCapture(e.pointerId); } catch (_) {} });
    pic.addEventListener('pointermove', function (e) { if (!from) return; if (!dragging && Math.abs(e.clientX - from.x) > 9 && Math.abs(e.clientX - from.x) > Math.abs(e.clientY - from.y)) { dragging = true; stop(); } if (dragging) set(place(e).px * 100); });
    pic.addEventListener('pointerup', function (e) { if (from && !dragging && Math.abs(e.clientX - from.x) < 9 && Math.abs(e.clientY - from.y) < 9) pin(from.at); from = null; dragging = false; });
    pic.addEventListener('pointercancel', function () { from = null; dragging = false; });
    line.addEventListener('input', function () { stop(); set(+line.value); });
    line.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); var r = pic.getBoundingClientRect(); pin(place({ clientX: r.left + r.width * x / 100, clientY: r.top + r.height / 2 })); } });
    set(50); home();
    if (!still) { var t0 = 0, sway = function (t) { t0 = t0 || t; var s = (t - t0) / 1000; if (s > 5.2) return set(50); set(50 + 34 * Math.sin(s / 5.2 * Math.PI * 2) * Math.min(1, s)); timer = requestAnimationFrame(sway); }; setTimeout(function () { if (!from && !notes.length && !picked) timer = requestAnimationFrame(sway); }, 700); }
  }

  /* showpieces that move, while they are in sight */
  var clips = all('.big video'), net = navigator.connection || {};
  if (clips.length && !still && !net.saveData && 'IntersectionObserver' in window) {
    var io = new IntersectionObserver(function (l) { l.forEach(function (e) { var v = e.target; if (e.isIntersecting) { if (!v.src) v.src = v.dataset.src; var p = v.play(); if (p) p.then(function () { v.classList.add('on'); }, function () {}); } else if (v.src) v.pause(); }); }, { rootMargin: '120px', threshold: 0.2 });
    clips.forEach(function (v) { v.muted = true; io.observe(v); });
  }

  /* files dropped here open in the page maker: they go through this browser's own storage, not the internet */
  var drop = $('.dropin'), input = $('.make input');
  function hand(list) {
    list = [].slice.call(list || []); if (!list.length) return;
    var gone = false, go = function (h) { if (gone) return; gone = true; location.href = 'make/index.html' + h; }, put = function (files, no) {
      try { var r = indexedDB.open('betterartifacts-front', 1); r.onupgradeneeded = function () { r.result.createObjectStore('drop'); }; r.onerror = no;
        r.onsuccess = function () { try { var t = r.result.transaction('drop', 'readwrite'); t.objectStore('drop').put({ at: Date.now(), files: files }, 'files'); t.oncomplete = function () { go('#dropped'); }; t.onabort = no; } catch (_) { no(); } }; } catch (_) { no(); }
    };
    // Safari keeps no files in a private window, but it keeps what is in them; and where nothing is kept, the page maker says to choose them again
    put(list, function () {
      Promise.all(list.map(function (f) { return f.arrayBuffer().then(function (b) { return { name: f.name, type: f.type, inside: b }; }); })).then(function (l) { put(l, function () { go('#again'); }); }, function () { go('#again'); });
    });
  }
  if (drop) {
    drop.addEventListener('click', function () { input.click(); }); input.addEventListener('change', function () { hand(input.files); });
    drop.addEventListener('dragover', function (e) { e.preventDefault(); drop.classList.add('over'); }); drop.addEventListener('dragleave', function () { drop.classList.remove('over'); });
    drop.addEventListener('drop', function (e) { e.preventDefault(); drop.classList.remove('over'); var folder = [].slice.call(e.dataTransfer.items || []).some(function (i) { var n = i.webkitGetAsEntry && i.webkitGetAsEntry(); return n && n.isDirectory; }); if (folder) location.href = 'make/index.html#folder'; else hand(e.dataTransfer.files); });
    addEventListener('dragover', function (e) { e.preventDefault(); }); addEventListener('drop', function (e) { if (e.defaultPrevented) return; e.preventDefault(); hand(e.dataTransfer.files); });
  }

  /* finding an example */
  var q = $('.find input'), chips = all('.chips button'), cards = all('.card'), groups = all('.group'), g = '';
  function show() {
    var words = q.value.toLowerCase().split(/\s+/).filter(Boolean), n = 0;
    cards.forEach(function (c) { var on = (!g || c.dataset.g === g) && words.every(function (w) { return c.dataset.w.indexOf(w) >= 0; }); c.hidden = !on; if (on) n++; });
    groups.forEach(function (s) { s.hidden = !s.querySelector('.card:not([hidden])'); });
    $('.none').hidden = n > 0;
  }
  q.addEventListener('input', show);
  chips.forEach(function (b) { b.addEventListener('click', function () { g = b.dataset.g; chips.forEach(function (x) { x.setAttribute('aria-pressed', String(x === b)); }); show(); var t = document.getElementById('examples').getBoundingClientRect().top; if (t < 0) document.getElementById('examples').scrollIntoView(); }); });
  document.getElementById('copy').addEventListener('click', function () { var b = this, t = document.getElementById('say'); function ok() { b.textContent = 'Copied'; setTimeout(function () { b.textContent = 'Copy for your agent'; }, 2500); } function sel() { var r = document.createRange(); r.selectNodeContents(t); getSelection().removeAllRanges(); getSelection().addRange(r); } if (navigator.clipboard) navigator.clipboard.writeText(t.textContent).then(ok, sel); else sel(); });
})();
