/* The review page inside a game engine's editor, and the same page saved for people without it.
   Inside the editor the picture under review is the real thing in the editor's own viewport: this script tells the editor which
   version, frame, camera and values the page is on, and the editor answers with a picture of that moment to draw on.
   In a saved page (RK_WINDOW.shots) the same moments come from pictures taken beforehand, and nothing else is needed.
   Written for the browser built into an editor: Unreal's was Chromium 90 for years: no newer syntax here. */
(function () {
  'use strict';
  const U = window.RK_WINDOW || {}, ENGINE = U.engine || 'the editor', LIVE = !!U.live, ABSENT = !!U.absent, GAME = U.source === 'game' || ABSENT, // ABSENT: the asset isn't in this project, there are only pictures of it
     DATA = U.source === 'data', FLAT = !!U.flat, HOST = U.host || '', REMOTE = !!U.remote, WEB = !!U.web, REVIEWING = !!U.reviewing, OFF = U.off || [], FPS = U.fps || 60, FRAMES = U.frames || 1;
  const PAGE = U.source === 'page' || U.source === 'text'; // a page that was made elsewhere, or a text: the window only adds its bar
  const PLACES = !ABSENT && ['level', 'sequence', 'effect'].indexOf(U.source) >= 0; // it stands somewhere in the level
  const SCREEN = U.source === 'screen' && !ABSENT, PICS = REMOTE || SCREEN; // PICS: nothing to see in the viewport, so the page asks for its pictures
  const KEEPS = !REMOTE && !GAME && !DATA && !PAGE && !U.sheet; // whether a look can be kept here
  const BEFORE = KEEPS && !REVIEWING && !HOST && U.earlier; // whether an earlier one can come as a version of this review
  const cfg = JSON.parse(document.getElementById('rk-config').textContent);
  const el = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; };
  const two = (n) => String(n).padStart(3, '0');

  if (!FLAT && FRAMES === 1) document.documentElement.classList.add('ue-still'); // a level, a screen that doesn't move: nothing to play
  const tell = (kind, more) => { if (LIVE) window.RKLink.tell(kind, more); };

  /* ---------- what the page is on ---------- */
  const views = new Set(), pics = new Map();
  let want = null, wantKey = '', still = 0, lost = false, lastBeat = 0;
  const frameOf = (t) => Math.max(0, Math.min(FRAMES - 1, Math.floor(t * FPS + 1e-4)));
  const at = (v) => (SCREEN && !v.tokens.animation ? 0 : frameOf(v.ctx.time())); // a screen with no animation on stands still
  const valuesKey = (t) => JSON.stringify(Object.keys(t).sort().map((k) => [k, t[k]]));
  // Two or more assets side by side are versions of one review: which asset a version shows, also one made from it here
  const ofs = new Map();
  const of = (id) => { if (!U.compare) return ''; if (!ofs.has(id)) { const v = window.ReviewKit.versions().find((x) => x.id === id); if (!v) return id; ofs.set(id, (KEPT.get(v.from || id) || { of: v.from || id }).of); } return ofs.get(id); };
  const KEPT = new Map((U.versions || []).filter((x) => x.kept).map((x) => [x.id, x])); // looks that were kept as pictures: they stay as they were
  const shotKey = (opt, vals, cam, f) => [opt, vals, cam, f].join('|');

  // A picture for a moment: taken beforehand (a shot from the game, a shared page), or sent by the editor just now.
  let keyed = null; // a version is known by its values, so one you tried yourself finds its pictures too
  const baseOf = (id) => valuesKey((window.ReviewKit.versions().find((y) => y.id === id) || { base: {} }).base);
  function taken(v) {
    const k = KEPT.get(v.opt);
    if (k) { if (k.vals == null) k.vals = baseOf(k.id); return k.vals === v.vals ? k : null; }
    if (!keyed) { const all = window.ReviewKit.versions(); keyed = new Map((U.versions || []).filter((x) => !x.kept).map((x) => [of(x.id) + valuesKey((all.find((y) => y.id === x.id) || { base: {} }).base), x])); }
    return keyed.get(of(v.opt) + v.vals);
  }
  function pictureFor(v, cam, f) {
    const same = taken(v), name = same && (U.shots || {})[(same.reference ? 'reference' : cam) + '-' + same.id + '-' + two(same.frames ? Math.min(f, same.frames - 1) : f)];
    if (name && WEB && !(U.pictures || {})[name]) return { _bad: true }; // on its way
    const src = name ? (U.pictures || {})[name] || name : pics.get(shotKey(v.opt, v.vals, cam, f));
    return src ? load(src) : null;
  }
  const loaded = new Map(), losses = {};
  function lose(src) { // only the last few hundred pictures are kept: one from long ago is asked for again
    let had = false; for (const [k, x] of pics) if (x === src && (losses[k] = (losses[k] || 0) + 1) < 4) { pics.delete(k); had = true; }
    if (had) { loaded.delete(src); still = performance.now(); wantKey = ''; }
  }
  function load(src) {
    let im = loaded.get(src);
    if (!im) {
      im = new Image(); im.decoding = 'async'; im.onerror = () => { im._bad = true; if (LIVE) lose(src); }; im.src = src; loaded.set(src, im);
      if (LIVE && loaded.size > 160) loaded.delete(loaded.keys().next().value); // full size pictures: keep the last ones only
    }
    return im;
  }

  // what is no stage of the engine's is drawn by the page itself, and the kit shows a play bar as soon as something is mounted
  if (!FLAT) window.ReviewKit.mount('viewport', (host, tokens, ctx) => {
    const cam = host.dataset.cam, cv = el('canvas'), tag = el('span', 'ue-tag'), g = cv.getContext && cv.getContext('2d');
    host.append(cv, tag);
    const v = { opt: ctx.option, tokens, vals: valuesKey(tokens), ctx, host, cam };
    let raf = 0, drawn = '', had = false, sized = 0;
    const paint = (t) => {
      raf = requestAnimationFrame(paint);
      if (!host.offsetParent) return;
      if (t - sized > 400 || !sized) { sized = t || 1; const w = host.getBoundingClientRect().width; if (w) host.style.setProperty('--ue-s', (host.offsetWidth / w).toFixed(2)); } // the picture is shown smaller than it is: its words are not
      const f = at(v), im = pictureFor(v, cam, f), ready = im && im.complete && im.naturalWidth;
      const key = [f, v.vals, ready ? im.src : '', im && im._bad, lost, connected, v.ctx.playing].join('|');
      if (key === drawn) return;
      drawn = key;
      if (ready && g) {
        if (cv.width !== im.naturalWidth || cv.height !== im.naturalHeight) { cv.width = im.naturalWidth; cv.height = im.naturalHeight; }
        g.drawImage(im, 0, 0);
      }
      host.classList.toggle('ue-old', !ready); host.classList.toggle('ue-mid', !ready && (v.ctx.playing || !had)); had = had || ready;
      const name = (KEPT.get(v.opt) || {}).reference ? 'Reference' : camName(cam);
      tag.textContent = said(ready ? name : KEPT.has(v.opt) && !(im && !im._bad) && !(WEB && im) ? name + (taken(v) ? ' · not kept from here' : ' · kept as it was: try values on another version') : !LIVE ? name + ' · no picture for these values' : lost ? name + ' · ' + ENGINE + ' is not answering'
        : REMOTE && !connected ? name + ' · pictures came from ' + HOST + '\'s ' + ENGINE : SCREEN && !REMOTE ? name + ' · being drawn' : REMOTE ? name + (v.ctx.playing ? ' · playing in ' + HOST + '\'s ' + ENGINE : ' · picture on its way from ' + HOST)
          : GAME && im && !im._bad ? name + ' · loading' : GAME && im ? name + ' · on its way from ' + HOST
            : !GAME ? name + (v.ctx.playing ? ' plays in the viewport. Stop it to mark the picture' : ' · picture on its way') : taken(v) ? name + ' · loading' : 'Not shot with these values yet');
    };
    raf = requestAnimationFrame(paint);
    views.add(v);
    return { update(n) { v.tokens = n; v.vals = valuesKey(n); }, destroy() { cancelAnimationFrame(raf); views.delete(v); } };
  });
  // what is written on a picture isn't looked at by the script that translates the rest (speak.py)
  function said(t) { return window.rkSay ? window.rkSay(t) : t; }
  const camName = (id) => ((U.cameras || []).find((c) => c.id === id) || { name: id }).name;

  /* ---------- sounds: a MetaSound sounds different with other values, so it is played and recorded again for them ---------- */
  const recs = new Map(), SND = 'snd-sound';
  let since = 0, asking = '', wanted = '', first = null;
  const shown = () => { const all = window.ReviewKit.versions(); return all.find((x) => x.shown) || all[0]; };
  const BESIDE = U.beside || { all: [], silent: [] }; // values of other assets that go with this sound or texture, and those of them that nobody hears
  const inputsOf = (tokens) => valuesKey(Object.keys(tokens).filter((k) => k.indexOf('snd-') !== 0 && BESIDE.silent.indexOf(k) < 0).reduce((o, k) => { o[k] = tokens[k]; return o; }, {}));
  const recKey = (tokens) => tokens[SND] + '|' + inputsOf(tokens);
  function asRecorded(tokens) { // whether these are the values that the sound came with
    if (!first) { first = new Map(); for (const v of window.ReviewKit.versions()) if (!first.has(v.base[SND])) first.set(v.base[SND], inputsOf(v.base)); }
    return !first.has(tokens[SND]) || first.get(tokens[SND]) === inputsOf(tokens);
  }
  function listen() { // the version on screen: once its values rest, ask for a recording with them
    const v = shown(), key = v && recKey(v.tokens), now = performance.now();
    if (v && KEPT.has(v.tokens[SND]) && !asRecorded(v.tokens)) return status('It was kept as it was. Try values on another version', '');
    if (!v || asRecorded(v.tokens) || recs.has(key)) { if (wanted) { wanted = asking = ''; status(fine, 'on'); } return; }
    if (key !== wanted) { wanted = key; since = now; status('Not recorded with these values yet', ''); }
    if (LIVE && asking !== key && now - since > 500) { asking = key; tell('record', { of: v.tokens[SND], values: v.tokens, key }); }
  }
  window.RKHeard = (name, src) => window.ReviewKit.sound(name, src);
  if (U.source === 'sound') { window.ReviewKit.soundFor = (tokens) => (asRecorded(tokens) ? null : recs.get(recKey(tokens))); setInterval(listen, 200); }

  let put = null;
  function besides() { // they are tried in the project, as in every other review
    const v = shown(); if (!v || KEPT.has(v.from || v.id)) return;
    const now = JSON.stringify(BESIDE.all.map((k) => v.tokens[k]));
    if (put === null) put = JSON.stringify(BESIDE.all.map((k) => (v.base || v.tokens)[k]));
    if (now !== put) { put = now; tell('at', { of: v.id, values: v.tokens, frame: 0, cameras: [] }); }
  }
  if (FLAT && LIVE && !REMOTE && BESIDE.all.length) setInterval(besides, 150);

  /* ---------- live ---------- */
  function follow() {
    if (FLAT) return;
    requestAnimationFrame(follow);
    let on = Array.from(views).filter((v) => v.ctx.active() && v.host.offsetParent);
    if (!on.length) return;
    const kept = on.every((x) => KEPT.has(x.opt)) && !GAME;
    if (kept !== onKept) { onKept = kept; document.documentElement.classList.toggle('ue-look', kept || SCREEN); status(kept ? (on.every((x) => KEPT.get(x.opt).reference) ? 'A reference: only pictures' : 'Kept as it was: only pictures') : fine, kept ? '' : 'on'); }
    if (kept) { const beside = Array.from(views).filter((x) => x.host.offsetParent && !KEPT.has(x.opt)); on = beside.filter((x) => x.opt === beside[0].opt); } // the viewport goes with the one beside it
    if (!on.length) { wantKey = ''; return; }
    const v = on[0];
    if (GAME) { const need = !taken(v); if (bar && bar.classList.contains('ue-need') !== need) { bar.classList.toggle('ue-need', need); status(need ? 'These values have no shot yet' : fine, need ? '' : 'on'); } return; }
    const cams = on.map((x) => x.cam), f = at(v), playing = FRAMES > 1 && v.ctx.playing;
    const key = shotKey(v.opt, v.vals, cams.join('+'), f), now = performance.now();
    costNow(v, f);
    if (PICS) { // the effect plays in the other editor, or a screen that is drawn on its own: only pictures can be asked for
      if (key !== wantKey) { if (asked) { asked = false; tell('shoot', { shots: [] }); } wantKey = key; still = now; if (film && film.of !== [v.opt, v.vals, cams.join('+')].join('|')) endFilm(); }
      if (film) return filmStep(on, f);
      if (SCREEN && playing && v.tokens.animation && (!REMOTE || connected) && missing(on, Array.from({ length: FRAMES }, (_, i) => i)).length) return startFilm(true); // Play first gets what it needs
      if ((playing && !(SCREEN && !v.tokens.animation)) || !still || now - still < 180) return;
      still = 0;
      const shots = missing(on, [f]);
      if (shots.length) { asked = true; tell('shoot', { shots }); }
      return;
    }
    if (key !== wantKey || playing !== (want && want.playing)) {
      want = { option: v.opt, vals: v.vals, of: of(v.opt), values: v.tokens, frame: f, cameras: cams, playing, key, sound: playing && !!v.ctx.sound() };
      wantKey = key; still = now;
      tell('at', want);
    } else if (!playing && still && now - still > 180) { // stopped here: ask for a picture to draw on, of every version in sight
      still = 0;
      const shots = [];
      for (const x of on.concat(Array.from(views).filter((y) => y.opt !== v.opt && y.host.offsetParent && !KEPT.has(y.opt)))) {
        if (!pics.has(shotKey(x.opt, x.vals, x.cam, f))) shots.push(shot(x, f));
      }
      if (shots.length) tell('shoot', { shots: shots.slice(0, 24) });
    }
  }

  /* ---------- every frame of a moment that plays somewhere else ---------- */
  let asked = false, film = null, onKept = false;
  const shot = (x, f) => ({ option: x.opt, of: of(x.opt), vals: x.vals, values: x.tokens, camera: x.cam, frame: f });
  const missing = (on, frames) => {
    const shots = [];
    for (const f of frames) for (const x of on) if (!pics.has(shotKey(x.opt, x.vals, x.cam, f))) shots.push(shot(x, f));
    return shots;
  };
  function filmStep(on, f) {
    const all = missing(on, Array.from({ length: FRAMES }, (_, i) => (f + i) % FRAMES)), done = FRAMES * on.length - all.length; // the one you look at first
    if (done !== film.done) { film.done = done; status('Getting every frame: ' + done + ' of ' + FRAMES * on.length, 'on'); }
    if (!all.length) { const go = film.play; endFilm(); if (go) return document.querySelector('[data-act="play"]').click(); window.ReviewKit.say('Every frame is here. Press Play to see them move.', 6000); return; }
    if (film.waits && film.waits.some((k) => !pics.has(k))) return;
    const next = all.slice(0, 8);
    film.waits = next.map((x) => shotKey(x.option, x.vals, x.camera, x.frame));
    tell('shoot', { shots: next, film: true });
  }
  function endFilm() { if (!film) return; film = null; tell('shoot', { shots: [] }); status(fine, 'on'); together(); }
  function startFilm(play) {
    if (film) return endFilm();
    const on = Array.from(views).filter((v) => v.ctx.active() && v.host.offsetParent);
    if (!on.length) return;
    if (window.ReviewKit.playing()) document.querySelector('[data-act="play"]').click(); // it can't play what isn't here yet
    film = { of: [on[0].opt, on[0].vals, on.map((x) => x.cam).join('+')].join('|'), done: -1, waits: null, play: play === true };
    together();
  }

  /* ---------- what it costs: how many particles there are, on each frame that was seen ---------- */
  const costs = new Map(); // a version with its values -> { limit, frames: { frame: { a part of the effect: how many } } }
  let costKey = '', costSheet = null;
  const many = (n) => n.toLocaleString('en-US'), sum = (parts) => Object.keys(parts).reduce((n, k) => n + parts[k], 0);
  const mostOf = (c, count) => Object.keys(c.frames).reduce((b, f) => { const n = count(c.frames[f]); return n > b.n ? { n, f: +f } : b; }, { n: -1, f: 0 });
  const qualityOf = (id) => ((U.ways || []).find((x) => x.id === id && x.quality) || { id: '' }).id; // how players have it with other settings: that costs something else
  const costKeyOf = (opt, vals, q) => [opt, vals, q == null ? qualityOf(U.way) : q].join('|');
  function costNow(v, f) {
    const c = costs.get(costKeyOf(v.opt, v.vals)), parts = c && c.frames[f], b = bar && bar.querySelector('.ue-cost');
    const key = parts ? [v.opt, v.vals, U.way, f, Object.keys(c.frames).length].join('|') : c ? costKey : '';
    if (!b || key === costKey) return;
    costKey = key; b.hidden = !c;
    if (!c) return;
    const n = sum(parts), most = mostOf(c, sum).n;
    b.textContent = n === 1 ? '1 particle' : many(n) + ' particles'; b.dataset.bad = c.limit && most > c.limit ? '1' : '';
    if (costSheet && costSheet.isConnected && !v.ctx.playing) costList();
  }
  function costList() {
    const v = Array.from(views).find((x) => x.ctx.active()), c = v && costs.get(costKeyOf(v.opt, v.vals)); if (!c) return;
    const f = at(v), here = c.frames[f] || {}, most = mostOf(c, sum), seen = Object.keys(c.frames).length, names = [];
    for (const k of Object.keys(c.frames)) for (const n of Object.keys(c.frames[k])) if (names.indexOf(n) < 0) names.push(n);
    const body = el('div', '', '<p></p><table class="ue-costs"><thead><tr><th>Part</th><th>This frame</th><th>Most</th><th></th></tr></thead><tbody></tbody></table><div class="ue-others"></div><p class="ue-hint"></p><p class="ue-row"><button type="button" class="ue-all">Play it through</button><button type="button" class="ue-cancel">Close</button></p>');
    const row = (name, now, m, own) => {
      const tr = el('tr', '', '<td></td><td></td><td></td><td><button type="button"></button></td>'), b = tr.querySelector('button');
      tr.children[0].textContent = name; if (own) tr.children[0].dataset.verbatim = ''; tr.children[1].textContent = many(now); tr.children[2].textContent = many(Math.max(0, m.n));
      b.textContent = 'Frame ' + m.f; b.title = 'Go to the frame with the most'; b.onclick = () => { close(); window.ReviewKit.show(v.opt, { t: (m.f + 0.5) / FPS }); };
      return tr;
    };
    const rows = body.querySelector('tbody'), sorted = names.map((n) => [n, mostOf(c, (p) => p[n] || 0)]).sort((a, b) => b[1].n - a[1].n);
    for (const x of sorted) rows.append(row(x[0], here[x[0]] || 0, x[1], true));
    if (names.length > 1) { const all = row('All of it', sum(here), most); all.className = 'ue-sum'; rows.append(all); }
    const p = body.querySelector('p'), over = c.limit && most.n > c.limit;
    p.textContent = over ? 'More particles than your studio allows: ' + many(most.n) + ' on frame ' + most.f + ', and the limit is ' + many(c.limit) + '.' : 'At most ' + many(most.n) + ' particles, on frame ' + most.f + '.' + (c.limit ? ' The limit is ' + many(c.limit) + '.' : '');
    if (over) p.className = 'ue-over';
    const others = window.ReviewKit.versions().map((x) => [x, x.id !== v.opt && costs.get(costKeyOf(x.id, valuesKey(x.tokens)))])
      .concat([{ id: '', name: 'As you have it' }].concat((U.ways || []).filter((x) => x.quality)).filter((x) => x.id !== qualityOf(U.way)).map((x) => [{ label: x.name, said: true }, costs.get(costKeyOf(v.opt, v.vals, x.id))])).filter((x) => x[1]);
    for (const x of others) { const d = el('p', '', '<b data-verbatim></b><span></span>'), m = mostOf(x[1], sum); d.firstChild.textContent = x[0].label; if (x[0].said) delete d.firstChild.dataset.verbatim; d.lastChild.textContent = 'At most ' + many(m.n) + ' particles, on frame ' + m.f; body.querySelector('.ue-others').append(d); }
    body.querySelector('.ue-hint').textContent = seen < FRAMES ? 'Counted on ' + seen + ' of ' + FRAMES + ' frames so far.' : 'Counted on every frame.';
    const all = body.querySelector('.ue-all'); all.hidden = seen >= FRAMES; all.onclick = () => { all.disabled = true; tell('cost'); };
    const form = open('What it costs', body); costSheet = form; form.onsubmit = (e) => e.preventDefault(); form.querySelector('.ue-cancel').onclick = close;
  }

  const answers = {
    cost(m) {
      const k = costKeyOf(m.option, m.vals, m.quality || ''), had = costs.get(k), c = { limit: m.limit, frames: Object.assign(had ? had.frames : {}, m.frames) };
      costs.set(k, c); costKey = '';
      if (costs.size > 60) costs.delete(costs.keys().next().value);
    },
    heard(m) { // from the disk, or with a browser's connection the recording itself
      const here = () => { recs.set(m.key, m.name); window.ReviewKit.sound(m.name); if (wanted === m.key) { wanted = asking = ''; status(fine, 'on'); } };
      if (m.data) { window.RKHeard(m.name, m.data); return here(); }
      const s = el('script'); s.src = m.src; s.onload = here; document.head.append(s);
    },
    count(m) { status(m.left ? 'Go back into the game: it is caught in ' + m.left : 'Play. Press Catch it again when you are there', 'on'); },
    caught(m) { status(m.text, m.kind); },
    ready(m) { if (U.pin) { U.pin = false; const b = document.querySelector('[data-tool="pin"]'); if (b) b.click(); window.ReviewKit.say('Press on the picture and say what you mean', 5000); } lost = false; lastBeat = performance.now(); fine = WEB && FLAT ? 'From ' + HOST + '\'s project' : m.text || fine; status(fine, 'on'); },
    dirty(m) { document.documentElement.classList.toggle('ue-dirty', m.on); },
    beat() { lastBeat = performance.now(); if (lost) { lost = false; status(fine, 'on'); } },
    shot(m) { pics.set(shotKey(m.option, m.vals, m.camera, m.frame), m.src); },
    arrived(m) { if (m.url) { U.pictures = U.pictures || {}; U.pictures[m.src] = m.url; } else loaded.delete(m.src); }, // a picture of a shot that was still on its way
    invite(m) { code = m.code; links_ = m.links || []; invite(m.me); },
    people(m) { people = m.names; connected = people.length > 0; open_ = m.open; together(); if (WEB && !connected) { lost = false; status('Not live any more', ''); } },
    live(m) {
      const had = links.get(m.id);
      if (m.do === 'got') { if (had) had.got(m.s); return; }
      if (had) { links.delete(m.id); current.delete(m.id); had.gone(m.do === 'join' || WEB); } // the page around this one says why
      if (m.do !== 'join') return;
      const turn = ++turns; // words of a connection that was made anew since are not sent
      current.set(m.id, turn);
      const link = window.ReviewKit.liveOver((s) => { if (current.get(m.id) === turn && !(window.RKLink.slow() && s.indexOf('{"t":"ptr"') === 0)) tell('live', { id: m.id, s }); }, m.hosting);
      links.set(m.id, link);
    },
    way(m) { waysNow(m.id); },
    forget() { pics.clear(); if (film) film.waits = null; still = performance.now(); wantKey = ''; }, // something else in the level changed
    status(m) { status(m.text || fine, m.kind); },
    say(m) { window.ReviewKit.say(m.text, m.ms || 6000); },
    open(m) { window.ReviewKit.open(m.doc, m.name); },
    settings(m) { settings(m); },
    team(m) { teamed(m); },
    hand(m) { handForm(m); },
    came(m) { cameList(m); },
    earlier(m) { earlierList(m); },
    line(m) { lineForm(m); },
    sent(m) { whoSent(m.told); },
    checks(m) { status(fine, 'on'); checked(m.checks); checkList(m.checks); },
    capture(m) { progress(m); },
    graphs(m) { if (window.RKGraphs) window.RKGraphs.set(m.graphs, m.show); },
    since(m) { changes = m; const b = bar && bar.querySelector('.ue-since'); if (!b) return; b.hidden = !m.count; b.textContent = m.count + ' changed'; b.title = 'What changed since ' + m.since; },
  };
  if (LIVE) window.RKLink.on(answers);

  /* ---------- the bar over the review: what is under review, and what only the editor can do ---------- */
  let bar = null, statusEl = null;
  let fine = FLAT ? 'From the project' : DATA ? 'The game has these values at once' : SCREEN ? 'Drawn by ' + ENGINE : 'In the viewport'; // what the bar says when all is well
  function status(text, kind) { if (statusEl) { statusEl.textContent = text; statusEl.dataset.kind = kind || ''; } }
  // what can stand beside it, in one menu
  function compareMenu(button) {
    const line = (id, name, words) => button(id, '<b>' + name + '</b><small>' + words + '</small>', ''), lines = (KEEPS && !REVIEWING ? line('look', U.source === 'sound' ? 'Keep this sound' : 'Keep this look', 'It stays as it is now, as a version of its own, while you go on working: for before and after') : '')
      + (BEFORE || U.differs && !REMOTE && !HOST ? line('earlier', 'Earlier ones', BEFORE ? 'What your source control has of it, beside today\'s, on the same frame and camera' : 'What your source control has of it, and what is different today') : '')
      + (KEEPS && !FLAT && !REVIEWING ? line('reference', 'A reference', 'A picture or a clip from elsewhere, like a concept, a photo or filmed footage, beside it on the same frame') : '')
      + (U.stands && !ABSENT ? line('place', 'See it here too', 'It also stands where you are in the viewport, in the light there: on the same frame, from the same side') : '')
      + (U.even && !ABSENT ? line('even', 'In even light', 'In a room of its own, lit the same on every computer: as under a clear, a cloudy and an overcast sky') : '');
    return lines && '<span class="ue-drop ue-left">' + button('compare', 'Compare', 'Before and after, an earlier one, a reference, or another place') + '<span class="ue-menu" hidden>' + lines + '</span></span>';
  }
  function buildBar() {
    const button = (id, text, title, cls) => '<button type="button" data-ue="' + id + '" title="' + title + '"' + (cls ? ' class="' + cls + '"' : '') + '>' + text + '</button>';
    bar = el('div', 'ue-bar', (WEB ? '' : button('home', '‹ Reviews', 'All reviews. This one is kept')) + '<span class="ue-status" role="status"></span>'
      + (GAME && !HOST && !ABSENT ? (U.moment ? button('catch', 'Catch it again', 'Play, press it, and the game is caught three seconds later, with these values', 'ue-shoot ue-again') : button('catch', 'Shoot this version', 'Play, fire, and the next shot is caught with these values', 'ue-shoot')) : '')
      + (!REMOTE && !GAME && !FLAT && !PAGE ? button('fresh', 'New picture', DATA ? 'Takes the picture again, of the game as it is now' : 'Takes the picture again, with the changes that nobody saved yet', DATA ? '' : 'ue-fresh') : '')
      + (PLACES && !REMOTE ? button('spot', 'Note from here', 'Where you stand in the viewport becomes a picture to note on, and whoever reads the note can go there') : '')
      + compareMenu(button)
      + (U.opens && !REMOTE && !HOST ? button('openit', 'Open it', 'In its own editor in ' + ENGINE) : '')
      + (REMOTE && !GAME && !FLAT && FRAMES > 1 ? button('film', '', 'Gets the picture of every frame from ' + (WEB ? 'your colleague' : 'the other ' + ENGINE) + ', so that it can play here') : '')
      + ((U.ways || []).length ? '<span class="ue-way">' + button('ways', 'As in the game', 'How the viewport shows it, and the pictures: overdraw, shader complexity and more') + '<span class="ue-menu ue-ways" hidden></span></span>' : '')
      + (HOST ? '' : '<button type="button" class="ue-task" data-ue="task" hidden></button><button type="button" class="ue-checks" data-ue="checks" hidden></button><button type="button" class="ue-since" data-ue="since" hidden></button><button type="button" class="ue-logic" data-ue="logic" title="What is different in it" hidden></button><button type="button" class="ue-cost" data-ue="cost" title="What it costs: its particles by part, and on which frame there are the most" hidden></button><span class="ue-beside" hidden><button type="button" data-ue="before" aria-label="The one before">‹</button><span></span><button type="button" data-ue="after" aria-label="The next one">›</button></span><span class="ue-team" hidden></span>')
      + (HOST ? button('live', '', '') : (U.source === 'picture' || PAGE || REVIEWING ? '' : button('settings', 'Set up', FLAT ? 'The values that may change' : SCREEN ? 'Sizes of screen, and the values that may change' : 'Frames, cameras and the values that may change'))
        + '<span class="ue-drop">' + button('menu', 'Share', 'Show it to others') + '<span class="ue-menu" hidden>'
        + (REVIEWING ? '' : button('hand', '<b>Hand it over</b><small>A colleague looks when they have time, and approves it or asks for changes</small>', ''))
        + button('live', '', '')
        + ((PAGE && !U.share) || OFF.indexOf('web') >= 0 ? '' : button('share', '<b>Save a web page</b><small>' + (FLAT ? 'With all of it' : 'With every frame from every camera') + ', for people without ' + ENGINE + '</small>', ''))
        + (REVIEWING || (PAGE && !U.share) ? '' : button('came', '<b>Bring in feedback</b><small>A file that somebody sent back from the web page</small>', ''))
        + (PAGE || GAME || U.source === 'level' || REVIEWING ? '' : button('check', '<b>Check it</b><small>Data Validation, and the limits of your studio</small>', ''))
        + button('line', '<b>Line for the changelist</b><small>Which review it was, and who approved it</small>', '')
        + '</span></span>'
        + (REVIEWING ? button('answer', 'Answer', 'Approve it, or say what has to change', 'ue-main') : U.source === 'picture' || (PAGE && !U.writes) ? '' : button('apply', 'Apply', U.source === 'text' ? 'Put your edits into the file. Nothing else in it changes' : 'Put this version\'s values into the project. You see what changes first, and it is one undo step', 'ue-main'))));
    statusEl = bar.querySelector('.ue-status'); waysNow(U.way || null);
    document.body.append(bar);
    document.documentElement.classList.add('ue-live');
    if (REVIEWING) document.documentElement.classList.add('ue-answers'); // one button to answer with, not two
    if (window.ResizeObserver) new ResizeObserver(() => document.documentElement.style.setProperty('--ue-bar', bar.offsetHeight + 'px')).observe(bar);
    if (SCREEN || U.source === 'sound') document.documentElement.classList.add('ue-look'); // nothing of it is in the viewport: this page has to show it large
    document.addEventListener('click', (e) => { // the window is small: who opens the values has found the way around, and gets the room
      const tab = e.target.closest && e.target.closest('[data-panel]');
      if (tab) document.documentElement.classList.toggle('ue-values', tab.dataset.panel === 'tweak');
      if (e.target.closest && e.target.closest('[data-screenpick]')) tell('back');
    });
    together();
    status('Connecting to the editor', '');
    bar.addEventListener('click', (e) => {
      const b = e.target.closest('[data-ue]'); if (!b) return;
      const id = b.dataset.ue;
      if (id === 'menu' || id === 'compare') return drop(b.nextElementSibling.hidden && b);
      drop(false);
      if (id === 'reference') return referenceForm();
      if (id === 'hand') return tell('hand', { doc: window.ReviewKit.feedback() });
      if (id === 'answer') return answerForm();
      if (id === 'before' || id === 'after') return team && team.batch && team.batch[id] && beside(team.batch[id]);
      if (id === 'came') return tell('came');
      if (id === 'task') return tell('task');
      if (id === 'check') { status('Checking', ''); return tell('check'); }
      if (id === 'checks') return checkList(checks);
      if (id === 'since') return changes && sinceList(changes);
      if (id === 'cost') return costList();
      if (id === 'logic') { if (window.RKGraphs.asks()) tell('facts', {}); const f = open('What is different in it', window.RKGraphs.list(close)); f.onsubmit = (x) => x.preventDefault(); return; }
      if (id === 'ways') { const w = bar.querySelector('.ue-ways'); w.hidden = !w.hidden; if (!w.hidden) w.firstChild.focus(); return; }
      if (id === 'line') return tell('line');
      if (id === 'home') return tell('home', { doc: window.ReviewKit.feedback() });
      if (id === 'film') return startFilm();
      if (id === 'fresh') { const v = Array.from(views).find((x) => x.ctx.active()); if (v) for (const k of Array.from(pics.keys())) if (k.indexOf(v.opt + '|' + v.vals + '|') === 0) pics.delete(k); still = performance.now(); if (!DATA) tell('fresh', { doc: window.ReviewKit.feedback() }); return; }
      if (id === 'even') { const v = Array.from(views)[0]; return tell('even', { doc: window.ReviewKit.feedback(), camera: v ? v.cam : '' }); }
      if (id === 'place') { const v = Array.from(views)[0]; return tell('place', { doc: window.ReviewKit.feedback(), camera: v ? v.cam : '' }); }
      if (id === 'spot') return tell('spot', { doc: window.ReviewKit.feedback() });
      if (id === 'look') return tell('look', { versions: versions().filter((v) => v.id === (shown() || {}).id), sounds: made(), doc: window.ReviewKit.feedback() });
      if (id === 'openit') return tell('openit');
      if (id === 'earlier') return tell('earlier', { version: (shown() || {}).id });
      if (id === 'live') return window.ReviewKit.live().on ? document.querySelector('[data-act="live"]').click() : invite(U.me);
      if (id === 'apply' && PAGE) return tell('apply', { doc: window.ReviewKit.feedback(), texts: window.ReviewKit.texts ? window.ReviewKit.texts() : [] });
      if (id === 'apply') return tell('apply', { versions: versions(), pick: (versions().find((v) => v.picked) || shown() || {}).id }); // the pick, or without one the version on screen
      if (id === 'share') return tell('share', { versions: versions(), sounds: made() });
      if (id === 'catch') { // the shot you changed goes back to what was caught: the new values get a shot of their own
        const v = Array.from(views).find((x) => x.ctx.active()), mine = v && versions().find((x) => x.id === v.opt), values = v && Object.assign({}, v.tokens);
        if (!v) return;
        if (!mine.mine) window.ReviewKit.reset(v.opt);
        return tell('catch', { label: mine.mine ? mine.label : '', values, doc: window.ReviewKit.feedback() });
      }
      tell('settings');
    });
  }
  function waysNow(id) { // the ways in which the editor can show it, and the one that is on
    const box = bar && bar.querySelector('.ue-ways'), b = bar && bar.querySelector('[data-ue="ways"]'); if (!box) return;
    const all = [{ id: null, name: 'As in the game', hint: 'With its light and its materials' }].concat(U.ways), on = all.find((x) => x.id === id) || all[0];
    U.way = id; b.textContent = on.name; b.dataset.on = on.id ? '1' : ''; box.textContent = '';
    for (const x of all) { const o = el('button', '', '<b></b><small></small>'); o.type = 'button'; o.children[0].textContent = x.name; o.children[1].textContent = x.hint; o.setAttribute('aria-pressed', String(x === on)); o.onclick = () => { box.hidden = true; b.focus(); tell('way', { id: x.id }); }; box.append(o); }
  }
  const opened = () => bar && bar.querySelector('.ue-drop .ue-menu:not([hidden])');
  function drop(of) { // the menu of this button, and none beside it
    const now = opened(); if (now) { now.hidden = true; now.previousElementSibling.setAttribute('aria-expanded', 'false'); }
    if (!of) return;
    const m = of.nextElementSibling; m.hidden = false; of.setAttribute('aria-expanded', 'true'); (Array.from(m.children).find((x) => !x.hidden) || m).focus();
  }
  addEventListener('pointerdown', (e) => { if (bar && !(e.target.closest && e.target.closest('.ue-drop'))) drop(false); const w = bar && bar.querySelector('.ue-ways'); if (w && !(e.target.closest && e.target.closest('.ue-way'))) w.hidden = true; }, true);
  addEventListener('keydown', (e) => { const w = bar && bar.querySelector('.ue-ways'); if (e.key === 'Escape' && w && !w.hidden) { w.hidden = true; bar.querySelector('[data-ue="ways"]').focus(); e.stopPropagation(); } }, true);
  addEventListener('keydown', (e) => { const m = opened(); if (e.key === 'Escape' && m) { drop(false); m.previousElementSibling.focus(); e.stopPropagation(); } }, true);
  const made = () => (U.source === 'sound' ? versions().reduce((o, v) => { const n = !asRecorded(v.tokens) && recs.get(recKey(v.tokens)); if (n) o[v.id] = n; return o; }, {}) : {}); // the recordings with other values
  const versions = () => (window.ReviewKit.versions ? window.ReviewKit.versions() : []); // a page from before it had them
  let sheet = null;
  function close() { if (sheet) { sheet.remove(); sheet = null; } }
  function open(title, body) {
    close();
    sheet = el('div', 'ue-sheet', '<form><h2></h2><div class="ue-body"></div></form>');
    sheet.querySelector('h2').textContent = title;
    sheet.querySelector('.ue-body').append(body);
    sheet.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Escape') close(); }); // the review's own keys stay out of the form
    let typed = false; sheet.addEventListener('input', () => { typed = true; });
    sheet.addEventListener('pointerdown', (e) => { if (e.target === sheet && !typed && e.offsetX < sheet.clientWidth) close(); }); // beside the form: only while there is nothing to lose
    document.body.append(sheet);
    const first = sheet.querySelector('input,button,select'); if (first) first.focus();
    return sheet.querySelector('form');
  }

  /* ---------- a reference: pictures from elsewhere, beside the frame that the review is on ---------- */
  const WIDEST = 1920;
  function referenceForm() {
    const v = shown(), box = el('div', '', '<p>A concept, a photo, or a clip of the real thing: it becomes a version, so you go side by side, wipe across or lay one over the other.</p>'
      + '<label>Picture or clip<input name="file" type="file" accept="image/*,video/*" multiple></label><p class="ue-hint">Several pictures at once are the frames of one clip, in the order of their names.</p>'
      + '<label class="ue-begins" hidden>It begins at, in seconds<input name="from" type="number" min="0" step="any" value="0"></label><label>Name<input name="label" maxlength="60" placeholder="Reference"></label>'
      + '<p class="ue-hint ue-wrong" role="alert"></p><div class="ue-row">' + (U.textures ? '<button type="button" class="ue-selected">Use the selected texture</button>' : '') + '<button type="button" class="ue-cancel">Cancel</button><button class="ue-main">Put it beside</button></div>');
    const f = open('A reference beside it', box), wrong = (t) => { f.querySelector('.ue-wrong').textContent = t; }, go = f.querySelector('.ue-main');
    const put = (m) => tell('reference', Object.assign({ version: (v || {}).id, tokens: (v || {}).tokens, label: f.elements.label.value, doc: window.ReviewKit.feedback() }, m));
    f.querySelector('.ue-cancel').onclick = close;
    f.elements.file.onchange = () => { const x = f.elements.file.files[0]; wrong(''); f.querySelector('.ue-begins').hidden = !x || x.type.indexOf('video') !== 0; if (x && !f.elements.label.value) f.elements.label.value = x.name.replace(/\.[^.]*$/, '').slice(0, 60); };
    if (U.textures) f.querySelector('.ue-selected').onclick = () => { put({ selected: true }); close(); };
    f.onsubmit = (e) => {
      e.preventDefault(); const files = Array.from(f.elements.file.files).sort((a, b) => a.name.localeCompare(b.name, 'en', { numeric: true }));
      if (!files.length) return wrong('Choose a picture or a clip first.');
      go.disabled = true;
      (files[0].type.indexOf('video') === 0 ? clipFrames(files[0], Math.max(0, +f.elements.from.value || 0), put, () => !f.isConnected) : pictureFrames(files.slice(0, FRAMES), put, () => !f.isConnected))
        .then(close, (x) => { go.disabled = false; wrong(x.message || String(x)); });
    };
  }
  function flatten(from, w, h) { // as large as it is needed here, and small enough to go along with a review
    const c = el('canvas'), k = Math.min(1, WIDEST / w); c.width = Math.max(1, Math.round(w * k)); c.height = Math.max(1, Math.round(h * k));
    const g = c.getContext('2d'); g.fillStyle = '#000'; g.fillRect(0, 0, c.width, c.height); g.drawImage(from, 0, 0, c.width, c.height); return c.toDataURL('image/jpeg', 0.9);
  }
  async function pictureFrames(files, put, stop) {
    for (let i = 0; i < files.length && !stop(); i++) {
      const url = URL.createObjectURL(files[i]), im = new Image();
      await new Promise((yes, no) => { im.onload = yes; im.onerror = () => no(new Error('This can\'t be read as a picture: ' + files[i].name)); im.src = url; });
      put({ at: i, of: files.length, data: flatten(im, im.naturalWidth, im.naturalHeight) }); URL.revokeObjectURL(url);
    }
  }
  async function clipFrames(file, from, put, stop) {
    const url = URL.createObjectURL(file), x = el('video'); x.muted = true; x.preload = 'auto';
    const event = (name, ms) => new Promise((yes, no) => { const t = setTimeout(() => no(new Error(CANT)), ms); x['on' + name] = () => { clearTimeout(t); yes(); }; x.onerror = () => { clearTimeout(t); no(new Error(CANT)); }; });
    const CANT = 'This window can\'t read that clip. A .webm works, or its frames as pictures, all chosen at once.';
    try {
      const ready = event('loadeddata', 20000); x.src = url; await ready;
      if (!isFinite(x.duration)) { const end = event('seeked', 20000); x.currentTime = 1e7; await end; } // a recorded .webm says how long it is only once it was at its end
      const long = isFinite(x.duration) ? x.duration : x.currentTime, n = Math.min(FRAMES, Math.max(1, Math.floor((long - from) * U.fps + 0.01)));
      if (from >= long) throw new Error('The clip ends before that.');
      for (let i = 0; i < n && !stop(); i++) { const there = event('seeked', 20000); x.currentTime = Math.min(long - 0.001, from + (i + 0.5) / U.fps); await there; put({ at: i, of: n, data: flatten(x, x.videoWidth, x.videoHeight) }); status('Frame ' + (i + 1) + ' of ' + n, ''); }
    } finally { x.removeAttribute('src'); URL.revokeObjectURL(url); }
  }

  /* ---------- together: a colleague in another editor sees the same frame, notes and pointer ---------- */
  const links = new Map(), current = new Map();
  let turns = 0;
  let connected = false, open_ = false, people = [], code = '', links_ = [];
  function together() {
    const all = bar && bar.querySelector('[data-ue="film"]');
    if (all) { all.hidden = !connected; all.textContent = film ? 'Stop' : 'Get every frame'; }
    if (film && REMOTE && !connected) film = null;
    const b = bar && bar.querySelector('[data-ue="live"]');
    if (!b) return;
    b.hidden = (!!HOST && !connected) || !window.ReviewKit.liveOver || OFF.indexOf('live') >= 0;
    const inMenu = !HOST && !connected && !open_, m = bar.querySelector('[data-ue="menu"] + .ue-menu'); // while it is on, it has its place in the bar
    if (m && inMenu !== (b.parentNode === m)) { if (inMenu) m.insertBefore(b, m.querySelector('[data-ue="share"]')); else bar.insertBefore(b, bar.querySelector('[data-ue="menu"]').parentNode); }
    if (inMenu) b.innerHTML = '<b>Review together</b><small>Now, on the same frame, in their ' + ENGINE + ' or in a web browser</small>';
    else b.textContent = connected ? 'Live · ' + (people.length + 1) : open_ ? 'Waiting for others' : 'Review together';
    b.title = connected ? 'Live with ' + people.join(', ') : 'A colleague sees the same frame, your notes and your pointer, in their own ' + ENGINE + ' or in a browser';
    b.classList.toggle('ue-onair', connected);
    if (!connected && !open_) code = '';
    if (sheet && sheet.dataset.invite) { if (connected && !shownWith) close(); else who(); }
  }
  let shownWith = false; // whether someone was here already when the code was asked for
  function who() { const p = sheet.querySelector('.ue-who'); if (p) p.textContent = connected ? 'Here now: ' + people.join(', ') : 'Nobody has joined yet. This closes when someone does.'; }
  function invite(me) {
    if (HOST) return window.ReviewKit.say(HOST + ' can invite more people');
    shownWith = connected;
    const body = el('div', '', code
      ? '<fieldset class="ue-withcode"><legend>They have ' + ENGINE + '</legend><p>Send this code. In their ' + ENGINE + ' they open Review, paste it under <b>Join a colleague\'s review</b> and press Join.</p>'
        + '<div class="ue-give"><textarea readonly rows="2" aria-label="The code"></textarea><button type="button" class="ue-copy ue-main">Copy the code</button></div></fieldset>'
        + '<fieldset><legend>' + (PAGE ? 'Look at it together' : 'They don\'t have ' + ENGINE) + '</legend><p>Send this link. It opens in their web browser, with nothing to install.</p>'
        + '<div class="ue-give"><textarea readonly rows="2" aria-label="The link"></textarea><button type="button" class="ue-copy ue-main">Copy the link</button></div>'
        + '<p class="ue-hint ue-more" hidden>If it doesn\'t open, this computer has other addresses to try: <select aria-label="Address in the link"></select></p></fieldset>'
        + '<p class="ue-hint ue-who"></p><p class="ue-hint">Both work on your network or VPN, for everyone you give them to, until you stop. Windows may ask once whether ' + ENGINE + ' may be reached: allow it for private networks.</p>'
        + '<p class="ue-row"><button type="button" class="ue-stop">Stop</button><button type="button" class="ue-cancel">Close</button></p>'
      : '<p>A colleague sees the same frame, your notes and your pointer as it happens, in their own ' + ENGINE + ' or in a web browser. You see theirs.</p>'
        + '<label>Your name <input name="me" maxlength="40" required></label>'
        + '<p class="ue-hint">You connect directly, over your network or VPN, and between two editors everything goes over TLS. Nothing listens before you make a code.</p>'
        + '<p class="ue-row"><button type="button" class="ue-cancel">Cancel</button><button type="submit" class="ue-main">Make a code</button></p>');
    const form = open('Review together', body), q = (s) => form.querySelector(s);
    sheet.dataset.invite = '1';
    q('.ue-cancel').onclick = close;
    if (!code) {
      form.elements.me.value = window.ReviewKit.me() || me || '';
      form.onsubmit = (e) => { e.preventDefault(); const name = window.ReviewKit.me(form.elements.me.value); tell('invite', { name, doc: window.ReviewKit.feedback() }); };
      return;
    }
    form.onsubmit = (e) => e.preventDefault(); q('.ue-withcode').hidden = PAGE;
    const boxes = form.querySelectorAll('textarea'), pick = q('.ue-more select'); boxes[0].value = code; boxes[1].value = links_[0] || ''; who();
    links_.forEach((x, i) => { const o = el('option'); o.value = i; o.textContent = x.split('/')[2]; pick.append(o); });
    q('.ue-more').hidden = links_.length < 2; pick.onchange = () => { boxes[1].value = links_[pick.value]; };
    form.querySelectorAll('.ue-copy').forEach((b, i) => { b.onclick = () => {
      copyFrom(boxes[i], b);
    }; });
    q('.ue-stop').onclick = () => { tell('leave'); close(); };
  }
  /* ---------- handed over: a colleague looks at it later, and their answer comes back with the project's files ---------- */
  let team = null, answered = false;
  function beside(x) { tell('beside', { id: x.id, doc: window.ReviewKit.feedback() }); }
  function nextOne(g) { // after an answer: the next one that waits for you, one press away
    const body = el('div', '', '<p></p><p class="ue-row"><button type="button" class="ue-cancel">Stay here</button><button type="submit" class="ue-main">Next: <b></b></button></p>'), form = open('Sent', body);
    form.querySelector('p').textContent = g.left + ' more of ' + g.name + (g.left === 1 ? ' waits for you.' : ' wait for you.'); form.querySelector('.ue-main b').textContent = g.next.name;
    form.querySelector('.ue-cancel').onclick = close; form.onsubmit = (e) => { e.preventDefault(); close(); beside(g.next); }; form.querySelector('.ue-main').focus();
  }
  function teamed(m) {
    team = m.text ? m : null;
    const t = bar && bar.querySelector('.ue-team'); if (!t) return;
    t.hidden = !team; t.textContent = m.text || ''; t.title = [m.text, m.signed ? 'Answered by ' + m.signed : '', m.note].filter(Boolean).join('. '); t.dataset.kind = m.kind || '';
    const k = bar.querySelector('.ue-task'); k.hidden = !m.task; k.textContent = m.task || ''; k.disabled = !m.tracked; k.title = m.tracked ? 'Open the task in your tracker' : 'The task it is for';
    if (m.checks) checked(m.checks);
    const g = m.batch, b1 = bar.querySelector('.ue-beside'); b1.hidden = !g;
    if (g) { b1.children[1].textContent = g.at + ' of ' + g.of; b1.title = g.name + (g.left ? ', ' + g.left + ' more for you' : ''); for (const k of ['before', 'after']) { const x = b1.querySelector('[data-ue="' + k + '"]'); x.disabled = !g[k]; x.title = g[k] ? g[k].name : ''; } }
    if (answered && g && g.done && g.next) { answered = false; nextOne(g); }
    bar.querySelector('[data-ue="line"]').hidden = !team;
    const b = bar.querySelector('[data-ue="answer"]'); if (b && m.from) b.textContent = 'Answer ' + m.from;
  }
  /* what the project itself says: the engine's checks, and the limits in ReviewKit/settings.json */
  let checks = null, changes = null;
  function sinceList(m) {
    const body = el('div', '', '<p></p><ul class="ue-changed"></ul><p class="ue-hint"></p><p class="ue-row"><button type="button" class="ue-cancel">Close</button></p>'), form = open('What changed since ' + m.since, body), list = form.querySelector('ul');
    const kinds = { value: 'Values', file: 'Files', cost: 'What it costs', level: 'In the level' }; let last = '';
    form.querySelector('p').textContent = m.count === 1 ? 'One thing is not as it was.' : m.count + ' things are not as they were.';
    for (const r of m.rows) {
      if (r.kind !== last && m.rows.some((x) => x.kind !== r.kind)) { const h = el('li', 'ue-kind'); h.textContent = kinds[r.kind]; list.append(h); } last = r.kind;
      const li = el('li'), b = el('b'), t = el('span'); b.textContent = r.what; b.dataset.verbatim = ''; t.textContent = r.text; li.append(b, t);
      if (r.id) { const go = el('button'); go.type = 'button'; go.textContent = 'Show it'; go.onclick = () => tell('thing', { id: r.id }); li.append(go); }
      list.append(li);
    }
    form.querySelector('.ue-hint').textContent = m.more ? 'And ' + m.more + ' more.' : ''; form.onsubmit = (e) => e.preventDefault(); form.querySelector('.ue-cancel').onclick = close;
  }
  function checked(c) {
    checks = c;
    const b = bar && bar.querySelector('.ue-checks'); if (!b) return;
    const n = c.bad.length, w = c.warn.length;
    b.hidden = !n && !w && !(c.good || []).length; b.dataset.bad = n ? '1' : ''; b.dataset.good = n || w ? '' : '1'; b.textContent = n ? n + (n === 1 ? ' problem' : ' problems') : w ? w + (w === 1 ? ' warning' : ' warnings') : 'Checks passed'; b.title = 'What Data Validation and your studio\'s limits say';
  }
  function checkWords(c) { return c.bad.length ? c.bad.length + (c.bad.length === 1 ? ' problem' : ' problems') + ' found' : c.warn.length ? 'No problems, ' + c.warn.length + (c.warn.length === 1 ? ' warning' : ' warnings') : c.count ? 'Everything your project checks is fine' : 'This project has no checks for it yet'; }
  function checkRows(c) {
    const u = el('ul', 'ue-checked');
    for (const [list, kind] of [[c.bad, 'bad'], [c.warn, 'warn'], [c.good || [], 'good']]) for (const x of list) {
      const li = el('li'); li.dataset.kind = kind; li.textContent = x; u.append(li);
      if (c.links && c.links[x]) { const b = el('button'); b.type = 'button'; b.textContent = 'Show the run'; b.onclick = () => tell('result', { line: x }); li.append(' ', b); }
    }
    return u;
  }
  function checkList(c) {
    const body = el('div', '', '<p></p><p class="ue-hint">From the project\'s own checks, the limits in ReviewKit/settings.json, and what builds and tests said. The checks are asked when somebody presses Check it, and when a review is handed over.</p><p class="ue-row"><button type="button" class="ue-cancel">Close</button></p>');
    const form = open('What the project says about it', body); form.querySelector('p').textContent = checkWords(c) + '.'; form.querySelector('.ue-hint').before(checkRows(c));
    form.onsubmit = (e) => e.preventDefault(); form.querySelector('.ue-cancel').onclick = close;
  }
  function whoSent(told) { const s = document.querySelector('.ue-sent'); if (s) s.replaceChildren(...told.map((x) => { const p = el('p', 'ue-hint'); p.textContent = x; return p; })); }
  function lineForm(m) {
    const body = el('div', '', '<p>Paste it into the description of your changelist or commit, so everyone sees that it was reviewed.</p><div class="ue-give"><textarea readonly rows="2" aria-label="The line"></textarea><button type="button" class="ue-copy ue-main">Copy</button></div><div class="ue-sent" role="status"></div><p class="ue-row"><button type="button" class="ue-cancel">Close</button></p>');
    const form = open('Line for the changelist', body), box = form.querySelector('textarea'); box.value = m.line; if (m.asking) whoSent(['Asking who submitted the answers']);
    form.onsubmit = (e) => e.preventDefault(); form.querySelector('.ue-cancel').onclick = close;
    form.querySelector('.ue-copy').onclick = (e) => copyFrom(box, e.target);
  }
  function copyFrom(box, b) { box.select(); let ok = false; try { ok = document.execCommand('copy'); } catch (x) { /* not allowed here */ } b.textContent = ok ? 'Copied' : 'Press Ctrl+C to copy'; }
  function handForm(m) {
    const body = el('div', '', '<p class="ue-state"></p><ul class="ue-warn"></ul>'
      + '<label class="ue-wide">Who should look at it? <input name="to" maxlength="400" required placeholder="Kim, Sam" autocomplete="off"></label><div class="ue-names"></div><p class="ue-hint ue-steps">Kim, Sam: both at once. Kim &gt; Sam: Sam once Kim has approved it.</p>'
      + '<label class="ue-wide">What should they look at? <textarea name="note" rows="3" maxlength="2000" placeholder="Is the tail still too long up close?"></textarea></label>'
      + '<label class="ue-wide">The task it is for, if there is one <input name="task" maxlength="300" placeholder="ABC-123" autocomplete="off"></label>'
      + '<div class="ue-found"></div>'
      + '<label class="ue-wide">Your name <input name="me" maxlength="40" required></label>'
      + '<label class="ue-check ue-carry"><input name="carry" type="checkbox"> <span></span></label>'
      + '<label class="ue-check ue-along"><input name="along" type="checkbox"> <span></span></label>'
      + '<label class="ue-check ue-submit"><input name="submit" type="checkbox"> <span></span></label>'
      + '<p class="ue-hint ue-how"></p><p class="ue-row"><button type="button" class="ue-closeit">Close this review</button><button type="button" class="ue-cancel">Cancel</button><button type="submit" class="ue-main">Hand it over</button></p>');
    const form = open(m.round > 1 ? 'Hand over round ' + m.round : 'Hand it over', body), q = (s) => form.querySelector(s), f = form.elements;
    q('.ue-state').textContent = m.state; q('.ue-state').hidden = !m.state;
    for (const w of m.warn) { const li = el('li'); li.textContent = w; q('.ue-warn').append(li); }
    q('.ue-warn').hidden = !m.warn.length;
    f.task.value = m.task || ''; f.task.parentNode.hidden = !m.tracker && !m.task;
    if (m.checks) { checked(m.checks); if (m.checks.bad.length || m.checks.warn.length) { q('.ue-found').textContent = checkWords(m.checks) + '. They see it too.'; q('.ue-found').append(checkRows(m.checks)); } }
    f.to.value = m.to; f.me.value = m.me || ''; f.submit.checked = m.submit;
    for (const n of m.names) { const b = el('button'); b.type = 'button'; b.textContent = n; b.onclick = () => { const has = f.to.value.trim(); if (!has.split(/[,;>]/).some((x) => x.trim().toLowerCase() === n.toLowerCase())) f.to.value = has + (!has ? '' : /[,;>]$/.test(has) ? ' ' : ', ') + n; f.to.focus(); }; q('.ue-names').append(b); }
    q('.ue-submit').hidden = !m.control; q('.ue-submit span').textContent = 'Submit the review to ' + m.control + ' now, so they get it. Only its own new files, nothing else of yours';
    q('.ue-how').textContent = 'It goes ' + (m.shared ? 'into the folder your studio shares' : 'with the project, in ReviewKit/team') + ': your notes, the cameras and the values' + (GAME ? ', and the pictures of the shots' : '') + '. They open Review in their ' + ENGINE + ' and find it under Waiting for you.' + (m.kept ? ' The looks you kept go with it.' : '') + (REMOTE || GAME || PAGE ? '' : ' Without pictures, what they see is their own copy, so it has to be the same version as yours.') + (m.chat ? ' Your studio\'s chat gets a line that names you, them and the asset.' : '');
    const mine = versions().filter((v) => !KEPT.has(v.id)), n = m.pictures * mine.length;
    q('.ue-along').hidden = !m.pictures; f.along.checked = !!m.along; if (m.dirty) f.along.onchange = () => { q('.ue-main').disabled = !f.along.checked; };
    q('.ue-along span').textContent = 'Send ' + (n === 1 ? (U.source === 'sound' ? 'the sound' : 'a picture') : n + ' pictures') + ' along, so they see yours, also where they don\'t have it yet';
    const mb = m.carry && Math.max(0.1, m.carry.size / 1048576).toFixed(1); q('.ue-carry').hidden = !m.carry; f.carry.checked = !!(m.carry && m.carry.on);
    if (m.carry) q('.ue-carry span').textContent = (m.carry.n === 1 ? 'Send the asset itself along (' + mb + ' MB)' : 'Send the ' + m.carry.n + ' assets themselves along (' + mb + ' MB)') + ', so they see it live before you submit it';
    q('.ue-closeit').hidden = !m.open; q('.ue-closeit').title = 'Done with it: nobody is asked any more'; q('.ue-closeit').onclick = () => { tell('closed'); close(); };
    q('.ue-cancel').onclick = close; q('.ue-main').disabled = m.stop;
    form.onsubmit = (e) => { e.preventDefault(); tell('handed', { to: f.to.value, note: f.note.value, task: f.task.value, name: window.ReviewKit.me(f.me.value) || f.me.value, submit: f.submit.checked, carry: !!m.carry && f.carry.checked, along: m.pictures && f.along.checked ? versions().filter((v) => !KEPT.has(v.id)) : [], sounds: made(), doc: window.ReviewKit.feedback() }); close(); };
  }
  function cameList(m) {
    const body = el('div', '', '<p></p><div class="ue-files"></div><p class="ue-row"><button type="button" class="ue-again">Look again</button><button type="button" class="ue-cancel">Close</button></p>');
    const form = open('Bring in feedback', body), list = form.querySelector('.ue-files');
    form.querySelector('p').textContent = m.files.length ? 'These came for this review. Press one to see it beside your own notes.' : 'Nothing has come for this review yet. When somebody presses Send on the web page they get a small file: put it in your Downloads or in the project\'s ReviewKit folder.';
    for (const f of m.files) { const b = el('button', 'ue-file', '<b></b><small></small>'); b.type = 'button'; b.children[0].textContent = f.who; b.children[1].textContent = [f.notes + (f.notes === 1 ? ' note' : ' notes'), f.old ? 'about round ' + f.round : '', new Date(f.at * 1000).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }), f.file].filter(Boolean).join(' · '); b.disabled = f.old; b.onclick = () => { tell('bring', { n: f.n }); close(); }; list.append(b); }
    form.onsubmit = (e) => e.preventDefault(); form.querySelector('.ue-again').onclick = () => tell('came'); form.querySelector('.ue-cancel').onclick = close;
  }
  function earlierList(m) { // what was submitted of it before: press one, and it comes as a version of its own
    const body = el('div', '', '<p></p><div class="ue-files"></div><p class="ue-row"><button type="button" class="ue-cancel">Close</button></p>');
    const form = open('Earlier ones', body), list = form.querySelector('.ue-files');
    form.querySelector('p').textContent = BEFORE ? 'What ' + m.with + ' has of it. Press one to see it beside today\'s. The file in your project stays as it is.' : 'What ' + m.with + ' has of it. Press one to see in ' + ENGINE + ' what is different today. The file in your project stays as it is.';
    m.list.forEach((x, i) => {
      const b = el('button', 'ue-file', '<b></b><small></small>'), day = x.when ? new Date(x.when).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : ''; b.type = 'button';
      b.children[0].textContent = x.words || x.name; b.children[1].textContent = [i ? '' : 'the last one submitted', x.name, x.by, day].filter(Boolean).join(', ');
      const differ = () => { close(); tell('earlier', { id: x.id, version: m.version, differ: true, name: x.name, by: x.by, when: x.when }); };
      b.onclick = BEFORE ? () => { close(); tell('earlier', { id: x.id, version: m.version, label: x.name + (x.by ? ' by ' + x.by : ''), words: [x.words, day].filter(Boolean).join(', '), doc: window.ReviewKit.feedback() }); } : differ;
      if (!BEFORE || !U.differs) return list.append(b);
      const row = el('div', 'ue-two'), d = el('button', 'ue-differ'); d.type = 'button'; d.textContent = 'Differences'; d.title = 'Opens ' + ENGINE + '\'s own window with what is different today'; d.onclick = differ;
      row.append(b, d); list.append(row);
    });
    form.onsubmit = (e) => e.preventDefault(); form.querySelector('.ue-cancel').onclick = close; if (list.firstChild) list.querySelector('button').focus();
  }
  const SAYS = [['approved', 'Approve', 'It is right as it is'], ['approved-with-changes', 'Approve with changes', 'My notes go in, and nobody has to show it again'], ['changes-required', 'Ask for changes', 'I want to see it again'], ['', 'Only send my notes', 'No decision yet']];
  const highOf = (doc) => Object.values(doc.options || {}).flatMap((o) => (o.marks || []).filter((m) => m.priority === 'high')); // what has to change before it is right
  function answerForm() {
    const doc = window.ReviewKit.feedback(), n = Object.keys(doc.options || {}).reduce((k, id) => k + ((doc.options[id].marks || []).length) + (doc.options[id].note ? 1 : 0), doc.overall ? 1 : 0), who = team ? team.from : '';
    const body = el('div', '', '<div class="ue-says"></div><p class="ue-hint"></p><label class="ue-check ue-all"><input name="all" type="checkbox"> <span></span></label><p class="ue-row"><button type="button" class="ue-cancel">Cancel</button><button type="submit" class="ue-main">Send it</button></p>');
    const form = open('Your answer to ' + who, body), says = form.querySelector('.ue-says'), now = doc.approval, send = form.querySelector('.ue-main'), ready = () => { send.disabled = !form.querySelector('.ue-say input:checked'); };
    for (const [k, word, what] of SAYS) { const l = el('label', 'ue-say', '<input type="radio" name="say"><span><b></b><small></small></span>'), i = l.querySelector('input'); i.value = k; i.checked = k === now; l.querySelector('b').textContent = word; l.querySelector('small').textContent = what; says.append(l); }
    const high = highOf(doc).length, first = says.firstChild.querySelector('input');
    if (high) { first.disabled = true; first.checked = false; says.firstChild.title = 'Lower the note first, or choose another answer'; says.firstChild.querySelector('small').textContent = high === 1 ? 'Not while a note of yours is marked High' : 'Not while ' + high + ' notes of yours are marked High'; }
    else if (checks && checks.hold) { first.disabled = true; first.checked = false; says.firstChild.title = 'This folder waits for that result'; says.firstChild.querySelector('small').textContent = checks.hold; }
    const more = team && team.batch ? team.batch.left : 0, every = form.elements.all;
    every.parentNode.hidden = !more; every.nextElementSibling.textContent = 'The same answer for the ' + (more === 1 ? 'other one' : more + ' others') + ' of ' + (more ? team.batch.name : '') + (more === 1 ? ' that still waits' : ' that still wait') + ' for you, without looking at ' + (more === 1 ? 'it' : 'them');
    ready(); says.onchange = ready; // nobody approves by pressing Enter
    form.querySelector('.ue-hint').textContent = n ? 'Your ' + (n === 1 ? 'note goes' : n + ' notes go') + ' with it.' : 'You left no notes. Cancel to add some: Note and Draw are at the bottom.';
    form.querySelector('.ue-cancel').onclick = close;
    form.onsubmit = (e) => { e.preventDefault(); const say = form.elements.say.value, all = !!more && every.checked && !!say; close(); answered = !all; tell('sent', { all, doc: Object.assign(window.ReviewKit.feedback(), { status: 'sent', sentAt: new Date().toISOString(), approval: say || null }) }); };
  }
  function whereTo(doc) { // the author pressed Send: who is it for?
    const body = el('div', '', '<div class="ue-files"></div><p class="ue-row"><button type="button" class="ue-cancel">Cancel</button></p>'), form = open('Send it to whom?', body);
    const one = (word, what, go) => { const b = el('button', 'ue-file', '<b></b><small></small>'); b.type = 'button'; b.children[0].textContent = word; b.children[1].textContent = what; b.onclick = () => { close(); go(); }; form.querySelector('.ue-files').append(b); };
    one(team ? 'A colleague, as the next round' : 'A colleague', 'You write who. They look when they have time, and approve it or ask for changes', () => tell('hand', { doc: window.ReviewKit.feedback() }));
    one('Nobody yet', 'Your notes are kept with the project as a file, which an AI agent can read too', () => tell('sent', { doc }));
    form.onsubmit = (e) => e.preventDefault(); form.querySelector('.ue-cancel').onclick = close; form.querySelector('.ue-file').focus();
  }
  function progress(m) {
    if (m.done) { close(); if (m.text) window.ReviewKit.say(m.text, 9000); return; }
    if (!sheet || !sheet.dataset.progress) {
      const b = el('div', '', '<p></p><progress max="1" value="0"></progress><p class="ue-row"><button type="button">Stop</button></p>');
      open('Taking the pictures', b); sheet.dataset.progress = '1';
      b.querySelector('button').onclick = () => { tell('stop'); close(); };
    }
    sheet.querySelector('p').textContent = m.text; sheet.querySelector('progress').value = m.part || 0;
  }
  const KINDS = { float: 'number', int: 'whole number', bool: 'on or off', color: 'color', vec3: 'direction', text: 'text', choice: 'choice' };
  function settings(m) {
    const body = el('div', '', '<fieldset class="ue-long"><legend>Length</legend><label>Record at most <input name="longest" type="number" min="1" max="120"> seconds of a sound that has no end</label></fieldset>'
      + '<fieldset class="ue-level"><legend>Length</legend><label>Frames <input name="frames" type="number" min="1" max="600" required></label>'
      + '<label>Frames a second <input name="fps" type="number" min="1" max="240" required></label></fieldset>'
      + '<fieldset class="ue-path"><legend>Movement</legend><label class="ue-check"><input name="flies" type="checkbox"> The effect flies along a line, like a bullet</label>'
      + '<label>Speed (m/s) <input name="speed" type="number" min="1" max="5000" step="any"></label><label>Distance (m) <input name="distance" type="number" min="0.5" max="5000" step="any"></label></fieldset>'
      + '<fieldset class="ue-level"><legend>Cameras</legend><div class="ue-cams"></div><button type="button" class="ue-addcam">Add the viewport\'s view</button></fieldset>'
      + '<fieldset><legend>Values that may change</legend><p class="ue-find" hidden><input type="search" aria-label="Find a value" placeholder="Find a value"><button type="button">All of these</button><button type="button">None of these</button></p><div class="ue-vals"></div><button type="button" class="ue-addval">Add a value</button><p class="ue-hint"></p></fieldset>'
      + '<fieldset class="ue-looks"><legend>Kept as they were</legend><div></div><p class="ue-hint">Take the tick away, and its pictures are thrown away when you save.</p></fieldset>'
      + '<p class="ue-row"><button type="button" class="ue-cancel">Cancel</button><button type="submit" class="ue-main">Save</button></p>');
    const form = open('Set up this review', body), q = (s) => form.querySelector(s), named = (n) => form.elements[n];
    named('frames').value = m.frames; named('fps').value = m.fps; named('flies').checked = !!m.path;
    named('speed').value = m.path ? m.path.speed : 400; named('distance').value = m.path ? m.path.distance : 40;
    const paths = () => { named('speed').disabled = named('distance').disabled = !named('flies').checked; };
    named('flies').onchange = paths; paths(); q('.ue-path').hidden = m.source !== 'effect';
    q('.ue-long').hidden = !m.flat; form.querySelectorAll('.ue-level').forEach((f) => { f.hidden = !!m.flat; }); named('longest').value = m.longest || 30;
    q('.ue-hint').textContent = m.hint || '';
    const sizes = m.source === 'screen', levels = form.querySelectorAll('.ue-level');
    if (m.source === 'level' || DATA) levels[0].hidden = true;
    if (sizes) { levels[0].hidden = true; levels[1].querySelector('legend').textContent = 'Sizes of screen'; q('.ue-addcam').textContent = 'Add a size'; }
    const cams = q('.ue-cams'), vals = q('.ue-vals');
    const addCam = (c) => { const r = el('div', 'ue-item', '<input type="checkbox" aria-label="Use this camera"><input type="text" aria-label="Name" maxlength="24"><small></small>'); r._cam = c; r.children[0].checked = c.on !== false; r.children[1].value = c.name; r.children[2].textContent = c.from || ''; cams.append(r); };
    const addVal = (x) => { // the engine says what kind a value is and what it is today; a person only says how far it may go
      const r = el('div', 'ue-item ue-val', '<input type="checkbox" aria-label="May change"><input type="text" aria-label="Its name in the project" placeholder="Width"><small></small>'
        + '<span class="ue-range"><input type="number" step="any" aria-label="Lowest"><span>to</span><input type="number" step="any" aria-label="Highest"></span>');
      const c = r.children, known = !!x.kind, range = !known || /^(float|int|vec3)$/.test(x.kind);
      c[0].checked = x.on !== false; c[1].value = DATA && known ? x.name.split('/').pop().replace(U.name + '.', '').replace(/\.\d+$/, (n) => x.called ? ' ' + x.called.toLowerCase() : n) : x.name || ''; c[1].title = x.help || x.name || ''; c[1].readOnly = known;
      c[2].textContent = known ? KINDS[x.kind] + ', now ' + x.shown : 'read from ' + ENGINE + ' when you save';
      c[3].children[0].value = x.min == null ? '' : x.min; c[3].children[2].value = x.max == null ? '' : x.max; c[3].hidden = !range;
      r._val = x; vals.append(r); return r;
    };
    const looks = q('.ue-looks div'); q('.ue-looks').hidden = !(m.kept || []).length;
    for (const x of m.kept || []) { const r = el('div', 'ue-item', '<input type="checkbox" checked aria-label="Keep it"><input type="text" aria-label="Name" maxlength="60"><small></small>'); r._id = x.id; r.children[1].value = x.label; r.children[2].textContent = x.summary; looks.append(r); }
    (m.cameras || []).forEach(addCam); (m.values || []).forEach(addVal);
    const find = q('.ue-find'), rows = () => Array.from(vals.children), plain = (t) => t.toLowerCase().replace(/[^a-z0-9]+/g, '');
    find.hidden = (m.values || []).length < 16; // a table can have hundreds
    find.children[0].oninput = () => { const t = find.children[0].value.split(/\s+/).map(plain); rows().forEach((r) => { const n = plain(r.children[1].value.split('/').pop()); r.hidden = !t.every((x) => n.indexOf(x) >= 0); }); };
    [1, 2].forEach((i) => { find.children[i].onclick = () => rows().forEach((r) => { if (!r.hidden) r.children[0].checked = i === 1; }); });
    q('.ue-addval').onclick = () => addVal({}).children[1].focus();
    q('.ue-addcam').onclick = () => { if (sizes) { addCam({ name: '', from: 'width x height' }); const r = cams.lastChild.children[1]; r.placeholder = '2560 x 1440'; r.focus(); return; } addCam({ name: 'View ' + (cams.children.length + 1), viewport: true, from: 'where the viewport is now' }); };
    q('.ue-cancel').onclick = close;
    form.onsubmit = (e) => {
      e.preventDefault();
      const num = (x) => (x.value === '' ? null : +x.value);
      tell('setup', {
        longest: m.flat ? +named('longest').value : null,
        frames: +named('frames').value, fps: +named('fps').value,
        path: named('flies').checked && m.source === 'effect' ? { speed: +named('speed').value, distance: +named('distance').value } : null,
        cameras: Array.from(cams.children).map((r) => Object.assign({}, r._cam, { on: r.children[0].checked, name: r.children[1].value.trim() || r._cam.name })).filter((c) => c.name),
        values: Array.from(vals.children).map((r) => { const c = r.children; return Object.assign({}, r._val, { on: c[0].checked, name: r._val.kind ? r._val.name : c[1].value.trim(), min: num(c[3].children[0]), max: num(c[3].children[2]) }); }).filter((x) => x.name),
        kept: Array.from(looks.children).filter((r) => r.children[0].checked).map((r) => ({ id: r._id, label: r.children[1].value.trim() })),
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
      name: ENGINE,
      decides: !!(HOST || PAGE), // the author decides nothing about their own work, and a reviewer does when they answer
      to: PAGE ? '' : 'your team', // a page or a text can be an agent's, and says so itself
      hint: REVIEWING ? 'Send gives your answer to ' + (cfg.from || 'the author') + ', with your decision.' : PAGE ? '' : HOST ? 'Send gives your feedback to ' + HOST + '.' : 'Send asks who it is for: a colleague, or nobody yet.',
      store: U.store,
      place: PLACES && !REMOTE ? { label: 'Show it in the level', title: 'The viewport goes to where the note was made, and what is under it is selected', go(w) { const v = Array.from(views)[0]; tell('under', { camera: w.screen || (v ? v.cam : ''), at: w.at }); } } : null,
      live: { open() { invite(U.me); }, leave() { links.clear(); current.clear(); tell('leave'); } },
      save(name, data, type) { b64(data instanceof Blob ? data : new Blob([data], { type: type || 'text/plain' }), (text) => tell('save', { name, data: text })); },
      sent(doc) { if (REVIEWING) answerForm(); else if (HOST || PAGE) return tell('sent', { doc }); else whereTo(doc); return false; },
      changed() { keepTimer = keepTimer || setTimeout(() => { keepTimer = 0; tell('keep', { doc: window.ReviewKit.feedback() }); }, 1500); }, // the editor keeps a copy on disk, also while somebody goes on and on
    };
    addEventListener('DOMContentLoaded', () => {
      buildBar();
      if ((HOST || U.store) && U.me) window.ReviewKit.me(U.me); // the name you joined with, or are asked under
      window.RKLink.start({ page: 'review', kit: window.ReviewKit.version }, () => status(ENGINE + ' is not answering. Close this tab and open the review again.', 'bad'));
      setInterval(() => { if (window.RKLink.heard && !lost && performance.now() - lastBeat > 6000 && !(WEB && !connected)) { lost = true; status(ENGINE + ' is busy', 'bad'); } }, 1000);
      // The browser keeps the notes by itself. Where it can't, or on another computer, the editor's copy comes back.
      const mark = 'rk-window:' + (U.store || cfg.review);
      let had = null;
      try { had = localStorage.getItem(mark); localStorage.setItem(mark, '1'); } catch (e) { /* no storage: ask */ }
      if (!had) tell('restore');
      if (U.show || U.place) window.ReviewKit.show(U.show, U.place); // the shot that was just caught, or where you were
      follow();
    });
  }
})();
