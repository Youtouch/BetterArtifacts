/* The review page inside Unreal's editor, and the same page saved for people without it.
   Inside the editor the picture under review is the real effect in Unreal's own viewport: this script tells the editor which
   version, frame, camera and values the page is on, and the editor answers with a picture of that moment to draw on.
   In a saved page (RK_UNREAL.shots) the same moments come from pictures taken beforehand, and nothing else is needed.
   Written for the browser built into Unreal, which was Chromium 90 for years: no newer syntax here. */
(function () {
  'use strict';
  const U = window.RK_UNREAL || {}, LIVE = !!U.live, GAME = U.source === 'game', FPS = U.fps || 60, FRAMES = U.frames || 1;
  const cfg = JSON.parse(document.getElementById('rk-config').textContent);
  const el = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; };
  const two = (n) => String(n).padStart(3, '0');

  const tell = (kind, more) => { if (LIVE) window.RKLink.tell(kind, more); };

  /* ---------- what the page is on ---------- */
  const views = new Set(), pics = new Map();
  let want = null, wantKey = '', still = 0, lost = false, lastBeat = 0;
  const frameOf = (t) => Math.max(0, Math.min(FRAMES - 1, Math.floor(t * FPS + 1e-4)));
  const valuesKey = (t) => JSON.stringify(Object.keys(t).sort().map((k) => [k, t[k]]));
  const shotKey = (opt, vals, cam, f) => [opt, vals, cam, f].join('|');

  // A picture for a moment: taken beforehand (a shot from the game, a shared page), or sent by the editor just now.
  let keyed = null; // a version is known by its values, so one you tried yourself finds its pictures too
  function taken(vals) {
    if (!keyed) { const all = window.ReviewKit.versions(); keyed = new Map((U.versions || []).map((x) => [valuesKey((all.find((v) => v.id === x.id) || { base: {} }).base), x])); }
    return keyed.get(vals);
  }
  function pictureFor(v, cam, f) {
    const same = taken(v.vals), name = same && (U.shots || {})[cam + '-' + same.id + '-' + two(f)];
    const src = name ? (U.pictures || {})[name] || name : pics.get(shotKey(v.opt, v.vals, cam, f));
    return src ? load(src) : null;
  }
  const loaded = new Map();
  function load(src) {
    let im = loaded.get(src);
    if (!im) {
      im = new Image(); im.decoding = 'async'; im.src = src; loaded.set(src, im);
      if (LIVE && loaded.size > 160) loaded.delete(loaded.keys().next().value); // full size pictures: keep the last ones only
    }
    return im;
  }

  window.ReviewKit.mount('unreal', (host, tokens, ctx) => {
    const cam = host.dataset.cam, cv = el('canvas'), tag = el('span', 'ue-tag'), g = cv.getContext && cv.getContext('2d');
    host.append(cv, tag);
    const v = { opt: ctx.option, tokens, vals: valuesKey(tokens), ctx, host, cam };
    let raf = 0, drawn = '';
    const paint = () => {
      raf = requestAnimationFrame(paint);
      if (!host.offsetParent) return;
      const f = frameOf(ctx.time()), im = pictureFor(v, cam, f), ready = im && im.complete && im.naturalWidth;
      const key = [f, v.vals, ready ? im.src : '', lost].join('|');
      if (key === drawn) return;
      drawn = key;
      if (ready && g) {
        if (cv.width !== im.naturalWidth || cv.height !== im.naturalHeight) { cv.width = im.naturalWidth; cv.height = im.naturalHeight; }
        g.drawImage(im, 0, 0);
      }
      host.classList.toggle('ue-old', !ready);
      const name = camName(cam);
      tag.textContent = ready ? name : !LIVE ? name + ' · no picture for these values' : lost ? name + ' · Unreal is not answering'
        : !GAME ? name + ' · moving in the viewport' : taken(v.vals) ? name + ' · loading' : 'Not shot with these values yet';
    };
    raf = requestAnimationFrame(paint);
    views.add(v);
    return { update(n) { v.tokens = n; v.vals = valuesKey(n); }, destroy() { cancelAnimationFrame(raf); views.delete(v); } };
  });
  const camName = (id) => ((U.cameras || []).find((c) => c.id === id) || { name: id }).name;

  /* ---------- live ---------- */
  function follow() {
    requestAnimationFrame(follow);
    const on = Array.from(views).filter((v) => v.ctx.active() && v.host.offsetParent);
    if (!on.length) return;
    const v = on[0];
    if (GAME) { const need = !taken(v.vals); if (bar && bar.classList.contains('ue-need') !== need) { bar.classList.toggle('ue-need', need); status(need ? 'These values have no shot yet' : fine, need ? '' : 'on'); } return; }
    const cams = on.map((x) => x.cam), f = frameOf(v.ctx.time()), playing = v.ctx.playing;
    const key = shotKey(v.opt, v.vals, cams.join('+'), f), now = performance.now();
    if (key !== wantKey || playing !== (want && want.playing)) {
      want = { option: v.opt, values: v.tokens, frame: f, cameras: cams, playing, key };
      wantKey = key; still = now;
      tell('at', want);
    } else if (!playing && still && now - still > 180) { // stopped here: ask for a picture to draw on, of every version in sight
      still = 0;
      const shots = [];
      for (const x of on.concat(Array.from(views).filter((y) => y.opt !== v.opt && y.host.offsetParent))) {
        if (!pics.has(shotKey(x.opt, x.vals, x.cam, f))) shots.push({ option: x.opt, vals: x.vals, values: x.tokens, camera: x.cam, frame: f });
      }
      if (shots.length) tell('shoot', { shots: shots.slice(0, 24) });
    }
  }

  const answers = {
    caught(m) { status(m.text, m.kind); },
    ready(m) { lost = false; lastBeat = performance.now(); fine = m.text || fine; status(fine, 'on'); },
    beat() { lastBeat = performance.now(); if (lost) { lost = false; status(fine, 'on'); } },
    shot(m) { pics.set(shotKey(m.option, m.vals, m.camera, m.frame), m.src); },
    forget() { pics.clear(); still = performance.now(); wantKey = ''; }, // something else in the level changed
    status(m) { status(m.text, m.kind); },
    say(m) { window.ReviewKit.say(m.text, m.ms || 6000); },
    open(m) { window.ReviewKit.open(m.doc, m.name); },
    settings(m) { settings(m); },
    capture(m) { progress(m); },
  };
  if (LIVE) window.RKLink.on(answers);

  /* ---------- the bar over the review: what is under review, and what only the editor can do ---------- */
  let bar = null, statusEl = null;
  let fine = 'In the viewport'; // what the bar says when all is well
  function status(text, kind) { if (statusEl) { statusEl.textContent = text; statusEl.dataset.kind = kind || ''; } }
  function buildBar() {
    const button = (id, text, title, cls) => '<button type="button" data-ue="' + id + '" title="' + title + '"' + (cls ? ' class="' + cls + '"' : '') + '>' + text + '</button>';
    bar = el('div', 'ue-bar', button('home', '‹ Reviews', 'All reviews. This one is kept') + '<span class="ue-status" role="status"></span>'
      + (GAME ? button('catch', 'Shoot this version', 'Play, fire, and the next shot is caught with these values', 'ue-shoot') : '')
      + button('settings', 'Set up', 'Frames, cameras and the values that may change')
      + button('share', 'Share', 'One web page with every frame from every camera, for people without Unreal')
      + button('apply', 'Apply', 'Put this version\'s values into the project. You see what changes first, and it is one undo step', 'ue-main'));
    statusEl = bar.querySelector('.ue-status');
    document.body.append(bar);
    document.documentElement.classList.add('ue-live');
    document.addEventListener('click', (e) => { // the window is small: who opens the values has found the way around, and gets the room
      const tab = e.target.closest && e.target.closest('[data-panel]');
      if (tab) document.documentElement.classList.toggle('ue-values', tab.dataset.panel === 'tweak');
    });
    status('Connecting to the editor', '');
    bar.addEventListener('click', (e) => {
      const b = e.target.closest('[data-ue]'); if (!b) return;
      const id = b.dataset.ue;
      if (id === 'home') return tell('home', { doc: window.ReviewKit.feedback() });
      if (id === 'apply') return tell('apply', { versions: versions(), pick: (versions().find((v) => v.picked) || { id: (Array.from(views).find((x) => x.ctx.active()) || {}).opt }).id }); // the pick, or without one the version on screen
      if (id === 'share') return tell('share', { versions: versions() });
      if (id === 'catch') { // the shot you changed goes back to what was caught: the new values get a shot of their own
        const v = Array.from(views).find((x) => x.ctx.active()), mine = v && versions().find((x) => x.id === v.opt), values = v && Object.assign({}, v.tokens);
        if (!v) return;
        if (!mine.mine) window.ReviewKit.reset(v.opt);
        return tell('catch', { label: mine.mine ? mine.label : '', values, doc: window.ReviewKit.feedback() });
      }
      tell('settings');
    });
  }
  const versions = () => window.ReviewKit.versions();
  let sheet = null;
  function close() { if (sheet) { sheet.remove(); sheet = null; } }
  function open(title, body) {
    close();
    sheet = el('div', 'ue-sheet', '<form><h2></h2><div class="ue-body"></div></form>');
    sheet.querySelector('h2').textContent = title;
    sheet.querySelector('.ue-body').append(body);
    sheet.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Escape') close(); }); // the review's own keys stay out of the form
    sheet.addEventListener('pointerdown', (e) => { if (e.target === sheet) close(); });
    document.body.append(sheet);
    const first = sheet.querySelector('input,button,select'); if (first) first.focus();
    return sheet.querySelector('form');
  }
  function progress(m) {
    if (m.done) { close(); window.ReviewKit.say(m.text, 9000); return; }
    if (!sheet || !sheet.dataset.progress) {
      const b = el('div', '', '<p></p><progress max="1" value="0"></progress><p class="ue-row"><button type="button">Stop</button></p>');
      open('Taking the pictures', b); sheet.dataset.progress = '1';
      b.querySelector('button').onclick = () => { tell('stop'); close(); };
    }
    sheet.querySelector('p').textContent = m.text; sheet.querySelector('progress').value = m.part || 0;
  }
  const KINDS = { float: 'number', int: 'whole number', bool: 'on or off', color: 'color', vec3: 'direction' };
  function settings(m) {
    const body = el('div', '', '<fieldset><legend>Length</legend><label>Frames <input name="frames" type="number" min="1" max="600" required></label>'
      + '<label>Frames a second <input name="fps" type="number" min="1" max="240" required></label></fieldset>'
      + '<fieldset class="ue-path"><legend>Movement</legend><label class="ue-check"><input name="flies" type="checkbox"> The effect flies along a line, like a bullet</label>'
      + '<label>Speed (m/s) <input name="speed" type="number" min="1" max="5000" step="any"></label><label>Distance (m) <input name="distance" type="number" min="0.5" max="5000" step="any"></label></fieldset>'
      + '<fieldset><legend>Cameras</legend><div class="ue-cams"></div><button type="button" class="ue-addcam">Add the viewport\'s view</button></fieldset>'
      + '<fieldset><legend>Values that may change</legend><div class="ue-vals"></div><button type="button" class="ue-addval">Add a value</button><p class="ue-hint"></p></fieldset>'
      + '<p class="ue-row"><button type="button" class="ue-cancel">Cancel</button><button type="submit" class="ue-main">Save</button></p>');
    const form = open('Set up this review', body), q = (s) => form.querySelector(s), named = (n) => form.elements[n];
    named('frames').value = m.frames; named('fps').value = m.fps; named('flies').checked = !!m.path;
    named('speed').value = m.path ? m.path.speed : 400; named('distance').value = m.path ? m.path.distance : 40;
    const paths = () => { named('speed').disabled = named('distance').disabled = !named('flies').checked; };
    named('flies').onchange = paths; paths(); q('.ue-path').hidden = m.source !== 'effect';
    q('.ue-hint').textContent = m.hint || '';
    const cams = q('.ue-cams'), vals = q('.ue-vals');
    const addCam = (c) => { const r = el('div', 'ue-item', '<input type="checkbox" aria-label="Use this camera"><input type="text" aria-label="Name" maxlength="24"><small></small>'); r._cam = c; r.children[0].checked = c.on !== false; r.children[1].value = c.name; r.children[2].textContent = c.from || ''; cams.append(r); };
    const addVal = (x) => { // Unreal says what kind a value is and what it is today; a person only says how far it may go
      const r = el('div', 'ue-item ue-val', '<input type="checkbox" aria-label="May change"><input type="text" aria-label="Name in the effect" placeholder="Width"><small></small>'
        + '<input type="number" step="any" aria-label="Lowest"><span>to</span><input type="number" step="any" aria-label="Highest">');
      const c = r.children, known = !!x.kind, range = !known || /^(float|int|vec3)$/.test(x.kind);
      c[0].checked = x.on !== false; c[1].value = x.name || ''; c[1].readOnly = known;
      c[2].textContent = known ? KINDS[x.kind] + ', now ' + x.shown : 'read from Unreal when you save';
      c[3].value = x.min == null ? '' : x.min; c[5].value = x.max == null ? '' : x.max;
      if (!range) for (const i of [3, 4, 5]) c[i].hidden = true;
      r._val = x; vals.append(r); return r;
    };
    (m.cameras || []).forEach(addCam); (m.values || []).forEach(addVal);
    q('.ue-addval').onclick = () => addVal({}).children[1].focus();
    q('.ue-addcam').onclick = () => { addCam({ id: 'view-' + (cams.children.length + 1), name: 'View ' + (cams.children.length + 1), viewport: true, from: 'where the viewport is now' }); };
    q('.ue-cancel').onclick = close;
    form.onsubmit = (e) => {
      e.preventDefault();
      const num = (x) => (x.value === '' ? null : +x.value);
      tell('setup', {
        frames: +named('frames').value, fps: +named('fps').value,
        path: named('flies').checked && m.source === 'effect' ? { speed: +named('speed').value, distance: +named('distance').value } : null,
        cameras: Array.from(cams.children).map((r) => Object.assign({}, r._cam, { on: r.children[0].checked, name: r.children[1].value.trim() || r._cam.name })),
        values: Array.from(vals.children).map((r) => { const c = r.children; return Object.assign({}, r._val, { on: c[0].checked, name: c[1].value.trim(), min: num(c[3]), max: num(c[5]) }); }).filter((x) => x.name),
        doc: window.ReviewKit.feedback(),
      });
      close();
    };
  }

  /* ---------- start ---------- */
  function b64(blob, done) { const r = new FileReader(); r.onload = () => done(String(r.result).split(',')[1] || ''); r.readAsDataURL(blob); }
  if (LIVE) {
    let keepTimer = 0;
    window.ReviewKit.host = {
      name: 'Unreal',
      save(name, data, type) { b64(data instanceof Blob ? data : new Blob([data], { type: type || 'text/plain' }), (text) => tell('save', { name, data: text })); },
      sent(doc) { tell('sent', { doc }); },
      changed() { clearTimeout(keepTimer); keepTimer = setTimeout(() => tell('keep', { doc: window.ReviewKit.feedback() }), 1500); }, // the editor keeps a copy on disk
    };
    addEventListener('DOMContentLoaded', () => {
      buildBar();
      window.RKLink.start({ page: 'review', kit: window.ReviewKit.version }, () => status('Unreal is not answering. Close this tab and open the review again.', 'bad'));
      setInterval(() => { if (window.RKLink.heard && !lost && performance.now() - lastBeat > 6000) { lost = true; status('Unreal is busy', 'bad'); } }, 1000);
      // The browser keeps the notes by itself. Where it can't, or on another computer, the editor's copy comes back.
      const mark = 'rk-unreal:' + cfg.review;
      let had = null;
      try { had = localStorage.getItem(mark); localStorage.setItem(mark, '1'); } catch (e) { /* no storage: ask */ }
      if (!had) tell('restore');
      if (U.show) window.ReviewKit.show(U.show); // the shot that was just caught
      follow();
    });
  }
})();
