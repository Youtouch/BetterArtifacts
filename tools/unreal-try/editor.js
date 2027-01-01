/* A stand-in for Unreal's editor, to try the review window in a browser. The window on the right is the real one; what
   answers it here is this file instead of Unreal, with the bullet trail example's frames as the game, and things.js for the rest. */
(() => {
  'use strict';
  const $ = (id) => document.getElementById(id), sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const P = JSON.parse($('pages').textContent), KIT = $('kit').textContent, setups = P.setups, SHOT = 4, LATE = 2; // Client 2 sees the shot two frames later
  // A browser's link: this window is a colleague without Unreal, on the page that Unreal hands out (review_kit_core/join.html).
  // Between two windows of one browser the bytes go by a channel; between two computers it is a connection.
  if (location.hash.startsWith('#RKU-')) {
    window.RKSocket = () => {
      const ch = new BroadcastChannel('rk-try-' + location.hash.slice(1)), me = Math.random().toString(36).slice(2, 9);
      const sock = { send: (data) => ch.postMessage({ k: 'bytes', from: me, data }), close() { ch.postMessage({ k: 'hang', from: me }); setTimeout(() => ch.close(), 50); } };
      let heard = false;
      ch.onmessage = (e) => { if (e.data.to !== me) return; if (e.data.k === 'bytes') { heard = true; sock.onmessage({ data: e.data.data }); } else if (e.data.k === 'hang') sock.onclose(); };
      setTimeout(() => sock.onopen(), 0); setTimeout(() => { if (!heard) sock.onclose(); }, 4000);
      addEventListener('pagehide', () => sock.close());
      return sock;
    };
    document.documentElement.style.visibility = 'hidden';
    addEventListener('load', () => setTimeout(() => { document.open(); document.write(P.join); document.close(); document.documentElement.style.visibility = ''; }, 0)); // not while this page is still being read
    return;
  }
  // A window behind another one gets no frames to draw in, and a colleague may be waiting for a picture: then a timer does it.
  const raf = requestAnimationFrame.bind(window), caf = cancelAnimationFrame.bind(window), off = new Set();
  window.requestAnimationFrame = (f) => { let done = false, id = 0; const go = (t) => { if (done) return; done = true; if (!off.delete(id)) f(t); }; id = raf(go); if (document.hidden) setTimeout(() => go(performance.now()), 16); else setTimeout(() => go(performance.now()), 400); return id; };
  window.cancelAnimationFrame = (id) => { off.add(id); caf(id); };
  const today = { speed: 400, length: 2.5, lead: 0, width: 3, fade: 1.6, bright: 1, color: '#ffc46b', smoke: 0, 'smoke-life': 0.3 };
  const VIEW = { shooter: 'shooter', side: 'side', target: 'target', muzzle: 'muzzle', 'client-1': 'shooter', 'client-2': 'target' };

  /* ---------- the picture: the example's own cameras, asked for one moment at a time ---------- */
  const now = { tokens: today, frame: 0 }, made = {};
  const ready = (async () => {
    await Promise.all([...Object.values(SHOTS.plates), ...SHOTS.pictures].map((src) => { const im = new Image(); im.src = src; return im.decode().catch(() => {}); }));
    for (const cam of ['shooter', 'side', 'target', 'muzzle']) {
      const el = document.createElement('div'); el.dataset.cam = cam; $('cams').append(el);
      const inst = MOUNTS.camera(el, today, { option: 'x', time: () => (made[cam].frame + 0.5) / 60 });
      made[cam] = { inst, el, frame: 0 };
    }
    await sleep(400);
  })();
  // A canvas of this moment. The drawing runs on the page's own frames, so it is there two frames later.
  async function see(cam, tokens, frame) {
    const m = made[cam]; m.frame = Math.max(0, Math.min(32, frame)); m.inst.update(Object.assign({}, today, tokens));
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(r))));
    return m.el.querySelector('canvas');
  }
  const alone = () => at in setups && !shots[at]; // something by itself in the level, not a shot from the game
  const moment = (cam, tokens, frame) => (!alone() || at === 'effect' ? see(VIEW[cam] || 'shooter', tokens, frame) : at === 'data' ? RKThings.look() : at === 'screen' ? RKScreens.see(setups.screen.cameras.find((c) => c.id === cam).laid, frame, tokens) : RKThings.see(setups[at].source, cam, frame, setups[at].frames, tokens));
  const onScreen = [{ cv: $('view-1'), tag: $('tag-1') }, { cv: $('view-2'), tag: $('tag-2') }];
  function paint(i, from, name) { const g = onScreen[i].cv.getContext('2d'); g.drawImage(from, 0, 0, 1280, 720); onScreen[i].tag.textContent = name; }

  /* ---------- the window ---------- */
  const frame = $('window'); let at = 'home', seq = [], page = 0;
  const say = (m) => frame.contentWindow.postMessage({ rkGot: m }, '*');
  const BRIDGE = `<script>(function(){const was=console.log;console.log=function(t){if(String(t).slice(0,4)==='RKW ')parent.postMessage({rkw:String(t),page:PAGE},'*');else was.apply(console,arguments)};addEventListener('message',function(e){if(e.data&&e.data.rkGot&&window.RKLink)RKLink.got(e.data.rkGot)})})();<\/script>`;
  // the window follows the editor's language (review_kit_core/speak.py): here a person picks it, or the address has it (?lang=ja)
  const WORDS = JSON.parse($('words').textContent), spoken = $('lang'); let lang = new URLSearchParams(location.search).get('lang') || '';
  for (const [k, n] of Object.entries(WORDS.names)) spoken.add(new Option(n, k)); if (!WORDS.names[lang]) lang = ''; spoken.value = lang;
  let plain = false; const into = (html) => (!lang || plain ? html : html.replace('</head>', () => `<script type="application/json" id="rk-words">${JSON.stringify({ [lang]: WORDS.lines[lang] }).replaceAll('RK-ENGINE', 'Unreal').replace(/</g, '\\u003c')}<\/script><script>${WORDS.script}<\/script></head>`));
  function show(name, html) { at = name; page++; seq = []; frame.srcdoc = into(html).replace('<head>', () => '<head>' + BRIDGE.replace('PAGE', page)).replace('/*RK-KIT*/', () => KIT); }
  const pieces = new Map();
  addEventListener('message', (e) => {
    if (e.source !== frame.contentWindow || !e.data?.rkw || e.data.page !== page) return;
    const m = /^RKW (\d+) (\d+) (\d+) ([\s\S]*)$/.exec(e.data.rkw), have = pieces.get(m[1]) || []; have[+m[2]] = m[4]; pieces.set(m[1], have);
    if (Object.keys(have).length < +m[3]) return;
    pieces.delete(m[1]); const msg = JSON.parse(have.join('')); (on[at + ':' + msg.is] || on[msg.is] || (() => {}))(msg);
  });
  setInterval(() => { say({ is: 'beat' }); if (room) for (const l of room.web.values()) l.send({ k: 'here' }); }, 2000);

  /* ---------- the editor ---------- */
  const CONTENT = ['effect', 'animation', 'model', 'material', 'material-b', 'sound', 'screen', 'data'], PAIR = ['material', 'material-b']; // the two that can be compared
  let selected = 'effect', playing = false, waiting = null, busy = false, want = null, queue = [], doc = {}, reviews = []; const gone = new Map();
  const shots = { game: [], moment: [] }, versions = shots.game; // shots caught in the game: { id, label, summary, tokens, pictures }
  function homeState() {
    say({ is: 'home', selected: selected && (!playing || selected === 'data') ? { name: setups[selected].name, source: setups[selected].source, count: selected === 'pair' ? 2 : 1 } : null, game: playing ? 'The game is running: 2 players and a server' : '', waiting: !!waiting, moment: !!waiting?.moment,
      heard: playing && fired ? [{ asset: '/Game/FX/NS_BulletTrail', name: 'NS_BulletTrail' }] : [], reviews: reviews.filter((x) => !team.has(x.id) || !same(team.get(x.id).from, ME())), me: ME(), team: rows(), sync: 'Perforce', changes: playing ? '' : 'Perforce', joining: !!room && !room.host && !room.hosting, speaks: lang ? { name: WORDS.names[lang], now: !plain } : null });
  }
  function kept(source, more) { reviews = reviews.filter((r) => r.id !== source); reviews.unshift({ id: source, name: setups[source].name, source: setups[source].source, versions: 0, sent: 0, at: Math.round(Date.now() / 1000), ...more }); }
  function look() {
    const one = at === 'data' || at === 'moment' || !!waiting?.moment; $('split').dataset.two = playing && !one; $('play').textContent = playing ? 'Stop' : 'Play'; $('play').setAttribute('aria-pressed', playing); $('fire').hidden = !playing || one; $('rework').hidden = playing || !REWORK[at] || !!room?.host;
    for (const b of $('drawer').children) b.setAttribute('aria-pressed', b.dataset.source === selected || (selected === 'pair' && PAIR.includes(b.dataset.source))); $('hint').textContent = at === 'data' ? (playing ? 'The soldier runs and jumps with the values on the right. Change them, and it does at once.' : 'Press Play, then change the values while the game runs.') : one && playing ? 'The soldier runs and jumps, as if somebody played.' : playing ? (waiting ? 'Fire. The shot is caught on both screens.' : 'Two clients and a server are running. Press Fire.') : 'The viewport';
  }
  function say2(text) { say({ is: 'say', text, ms: 9000 }); }
  let fired = false;
  async function play(go) {
    if (busy) return;
    playing = go; fired = false; if (!go) waiting = null; look(); await idle(); if (at === 'home') homeState(); else if (!go) say({ is: 'caught', text: 'Shots from the game', kind: 'on' });
  }
  // gameplay values: the game goes on by itself and reads them at every moment
  let tuned = null, last = 0;
  const SOLDIER = Object.fromEntries(setups.data.values.map((v) => [v.name.split('.').slice(-2).join('-').toLowerCase(), v.value]));
  const live = () => playing && !busy && (at === 'data' ? tuned : (waiting?.moment || at === 'moment') && SOLDIER);
  function run() {
    if (!live()) { last = 0; return; }
    const t = performance.now(); if (last) paint(0, RKThings.play(live(), Math.min(0.1, (t - last) / 1000)), 'The game'); last = t; requestAnimationFrame(run);
  }
  async function idle() { await ready; if (at === 'data' || at === 'moment' || waiting?.moment) { paint(0, RKThings.look(), playing ? 'The game' : 'Perspective'); if (playing && !last) { last = performance.now(); run(); } return; } paint(0, await see('shooter', today, 0), playing ? 'Client 1' : 'Perspective'); if (playing) paint(1, await see('target', today, 0), 'Client 2'); }
  async function fire() {
    if (busy || !playing) return;
    busy = true; fired = true; $('fire').disabled = true;
    if (waiting) await caught(); else {
      for (let f = SHOT; f < 33; f++) { const a = await see('shooter', today, f); paint(0, a, 'Client 1'); paint(1, await see('target', today, f - LATE), 'Client 2'); }
      await idle(); if (at === 'home') homeState();
    }
    busy = false; $('fire').disabled = false;
  }
  // any moment of the game: a few seconds to go back into it, then every frame of it from the player and from two cameras that go along
  let counting = 0;
  // Takes a long row of pictures: coarser ones on a computer without a graphics card, which would need minutes
  async function row(todo) { RKThings.rough(true); try { await todo((draw) => draw().toDataURL('image/webp', 0.85)); } finally { RKThings.rough(false); } }
  async function count() {
    if (counting || !waiting?.moment) return; const mine = waiting; counting = 1;
    for (let n = 3; n > 0; n--) { say({ is: 'count', left: n }); await sleep(1000); if (waiting !== mine || !playing) { counting = 0; return; } }
    counting = 0; busy = true; const id = 'shot-' + (shots.moment.length + 1), n = 60 * mine.moment, pictures = {}, from = at; waiting = null; $('hint').textContent = 'Caught it. The game stands still between two frames.';
    await row(async (take) => { for (let f = 0; f < n; f++) {
      if (f % 3 === 0) { say(from === 'home' ? { is: 'progress', text: `Caught it. Frame ${f + 1} of ${n}`, part: f / n } : { is: 'caught', text: `Caught it. Frame ${f + 1} of ${n}`, kind: 'on' }); await sleep(0); }
      if (RKThings.drawn) RKThings.move(SOLDIER, 1 / 60);
      for (const c of setups.moment.cameras) pictures[`${c.id}-${id}-${String(f).padStart(3, '0')}`] = take(() => RKThings.along(c.id));
      if (f % 10 === 0) paint(0, RKThings.along('player'), 'Player');
    } });
    shots.moment.push({ id, label: 'Shot ' + (shots.moment.length + 1), summary: 'Caught in the game.', tokens: {}, pictures }); setups.moment.frames = n;
    busy = false; last = 0; kept('moment', { versions: shots.moment.length }); openGame('moment'); look(); idle(); if (room?.hosting) for (const to of room.mates.keys()) give(to);
  }
  async function caught() { // every view of the same instant, frame by frame, while the game stands still
    const w = waiting, id = 'shot-' + (versions.length + 1), t = { ...today, ...w.tokens }, pictures = {}, cams = setups.game.cameras; waiting = null;
    $('hint').textContent = 'Caught it. Both screens and the server stand still between two frames.';
    for (let f = 0; f < 33; f++) {
      say(at === 'home' ? { is: 'progress', text: `Caught it. Frame ${f + 1} of 33`, part: f / 33 } : { is: 'caught', text: `Caught it. Frame ${f + 1} of 33`, kind: 'on' });
      for (const c of cams) {
        const cv = await see(VIEW[c.id], t, c.id === 'client-2' ? f - LATE : f);
        pictures[`${c.id}-${id}-${String(f).padStart(3, '0')}`] = cv.toDataURL('image/webp', 0.8);
        if (c.id === 'client-1') paint(0, cv, 'Client 1'); if (c.id === 'client-2') paint(1, cv, 'Client 2');
      }
    }
    const diff = Object.keys(t).filter((k) => versions[0] && String(t[k]) !== String(versions[0].tokens[k])).slice(0, 2).map((k) => `${k[0].toUpperCase() + k.slice(1).replace('-', ' ')} ${t[k]}`).join(', ');
    versions.push({ id, label: w.label || diff || 'Shot ' + (versions.length + 1), summary: 'Caught in the game, 2 players.', tokens: t, pictures });
    kept('game', { versions: versions.length }); await idle(); look(); openGame(); if (room?.hosting) for (const id of room.mates.keys()) give(id);
  }
  /* ---------- handed over: in Unreal it travels with the project's files, here a made-up colleague hands one over and answers ---------- */
  let name = 'Ada', given = false; const ME = () => name, same = (a, b) => String(a).trim().toLowerCase() === String(b).trim().toLowerCase();
  const team = new Map([['animation', { from: 'Kim', to: ['Ada'], round: 1, note: 'Does the left foot slide when it lands?', task: 'ANIM-207', checks: { bad: [], warn: [], good: ['A_SoldierRun: Automation tests passed (412 of 412)'], links: { 'A_SoldierRun: Automation tests passed (412 of 412)': '#' }, count: 1 }, state: 'waiting', at: Date.now() - 5400000, answers: {}, history: [] }],
    ...['sound', 'material-b'].map((id, i) => [id, { from: 'Kim', to: ['Ada'], round: 1, note: 'Do they feel like the same gun?', task: 'GUN-31', state: 'waiting', at: Date.now() - 9000000, answers: {}, history: [], batch: { id: 'kim-1', name: 'Pistol, second pass', n: i + 1, of: 2 } }])]);
  const mates = (x) => (x?.batch ? [...team].filter(([, o]) => o.batch?.id === x.batch.id).sort((a, b) => a[1].batch.n - b[1].batch.n) : []), waits = (x) => !same(x.from, ME()) && stateOf(x) === 'waiting' && !x.answers[ME()];
  function besides(x) {
    const all = mates(x), n = all.findIndex(([, o]) => o === x), name = (e) => (e ? { id: e[0], name: setups[e[0]].name } : null), turn = all.slice(n + 1).concat(all.slice(0, Math.max(0, n))).filter(([, o]) => waits(o));
    return all.length < 2 ? {} : { batch: { name: x.batch.name, at: n + 1, of: all.length, before: name(all[n - 1]), after: name(all[n + 1]), next: name(turn[0]), left: theirs() ? turn.length : 0, done: !!theirs() && !waits(x) } };
  }
  const stepsOf = (t, me) => { const seen = [me.toLowerCase()]; return t.split('>').map((s) => s.split(/[,;]/).map((n) => n.trim()).filter((n) => n && !seen.includes(n.toLowerCase()) && seen.push(n.toLowerCase()))).filter((s) => s.length); }; // "Kim > Sam": one after the other
  const askedOf = (x) => (x ? (x.steps || [x.to]).map((s) => s.join(', ')).join(' > ') : ''), and = (l) => l.join(' and ');
  const waitsFor = (x) => { const steps = (x.steps || [x.to]).map((s) => s.filter((n) => !x.answers[n])), i = steps.findIndex((s) => s.length); return i < 0 ? '' : and(steps[i]) + (steps.slice(i + 1).flat().length ? ', then ' + and(steps.slice(i + 1).flat()) : ''); };
  const wordsOf = (x) => { const who = Object.keys(x.answers), say = who.map((n) => x.answers[n].approval); return x.state === 'closed' ? 'Closed by ' + x.from : say.includes('changes-required') ? who.join(' and ') + ' asks for changes' : who.length < x.to.length ? 'Waiting for ' + waitsFor(x) : say.includes(null) ? who.join(' and ') + ' sent notes' : `Approved${say.includes('approved-with-changes') ? ' with changes' : ''} by ${who.join(' and ')}`; };
  const stateOf = (x) => { const say = Object.values(x.answers).map((d) => d.approval); return x.state === 'closed' ? 'closed' : say.includes('changes-required') ? 'changes' : say.length < x.to.length ? 'waiting' : say.includes(null) ? 'notes' : 'approved'; };
  const rows = () => [...team].map(([id, x]) => ({ id, name: setups[id].name, source: setups[id].source, from: x.from, mine: same(x.from, ME()), words: wordsOf(x), state: stateOf(x), round: x.round, to: x.to, task: x.task || '', batch: x.batch || null, bad: x.checks ? x.checks.bad.length : 0, open: !['approved', 'closed'].includes(stateOf(x)), note: x.note, since: new Date(x.at).toISOString(), todo: same(x.from, ME()) ? ['changes', 'notes'].includes(stateOf(x)) : stateOf(x) === 'waiting' })).sort((a, b) => b.todo - a.todo);
  const here = (id) => { const x = team.get(id); return x && (given || same(x.from, ME())) ? x : null; }; // a review of your own of the same thing is another one
  const theirs = () => { const x = here(at); return x && !same(x.from, ME()) ? x : null; };
  function teamState() { const x0 = here(at), s = setups[at]; setTimeout(() => { // what is another one since: here only the two that Change the asset is for
      const rows = x0 && dirty.has(at) ? s.values.filter((v) => v.was != null && v.was !== v.value).map((v) => ({ kind: 'value', what: v.name.split('.').pop(), text: `${v.value}, was ${v.was}` })).concat({ kind: 'file', what: s.name, text: 'was changed' }) : [];
      say({ is: 'since', count: rows.length, since: stateOf(x0 || { answers: {}, to: [1] }) === 'approved' ? 'it was approved' : 'round 1', rows, more: 0 });
    }); const x = here(at), mine = x && theirs() && x.answers[ME()]; say({ is: 'team', text: !x ? '' : !theirs() ? wordsOf(x) : mine ? 'You ' + { approved: 'approved it', 'approved-with-changes': 'approved it with changes', 'changes-required': 'asked for changes' }[mine.approval || ''] : 'From ' + x.from, kind: x ? stateOf(x) : '', from: x?.from || '', reviewing: !!theirs(), round: x?.round, note: x?.note, task: x?.task || '', tracked: false, checks: x?.checks, ...besides(x) }); }
  const CHANGED = ['model', 'material', 'screen']; // what the made-up changelist holds
  const lineOf = (x, id = at) => `${x.task ? x.task + ' ' : ''}${setups[id].name}: ${wordsOf(x)[0].toLowerCase()}${wordsOf(x).slice(1)}, round ${x.round}`;
  function withTeam(source, html) {
    const x = here(source); if (!x) return html;
    const mine = same(x.from, ME()), more = { round: x.round, history: x.history, ...(mine ? {} : { from: x.from, question: x.note }) };
    return dress(html.replace(/(<script type="application\/json" id="rk-config">)([\s\S]*?)(<\/script>)/, (_, a, c, z) => a + JSON.stringify({ ...JSON.parse(c), ...more }).replace(/</g, '\\u003c') + z), { reviewing: !mine, me: ME(), store: `team-${source}-${x.from}` });
  }
  function later(source, x) { // the colleague is quick here; in Unreal it takes as long as it takes
    const who = x.to.find((n) => !x.answers[n]), round = x.round; if (!who) return;
    setTimeout(() => {
      if (team.get(source) !== x || x.round !== round || x.state === 'closed') return;
      const first = JSON.parse(/id="rk-config">([\s\S]*?)<\/script>/.exec(P[source])[1]), opt = shots[source] ? 'shot-1' : first.options?.[0]?.id || 'today', again = round > 1 || (x.batch && x.batch.n !== 2);
      x.answers[who] = { format: 'betterartifacts.feedback/1.3', review: first.review, round, reviewer: who, status: 'sent', approval: again ? 'approved' : 'changes-required', overall: again ? 'That is it.' : 'Nearly. One thing, see the note.',
        options: first.text ? {} : { [opt]: { label: 'Today', marks: again ? [] : [{ n: 1, id: 'k1', kind: 'pin', at: [0.55, 0.48], meaning: 'change', label: 'A bit softer here' }] } } };
      x.at = Date.now(); if (at !== source) { if (at === 'home') homeState(); return; }
      teamState(); say({ is: 'open', doc: x.answers[who], name: who }); say2(`${who} ${again ? 'approved it' : 'asks for changes'}. ${who} is made up for this page.`); later(source, x);
    }, 7000);
  }
  const checksOf = () => (at === 'model' ? { bad: ['SM_AmmoCrate has 24,576 triangles. The limit is 20,000.'], warn: [], count: 2 } : { bad: [], warn: [], count: 1 }); // made up: in Unreal, Data Validation and the studio's limits
  /* ---------- a look that is kept as pictures, while the asset goes on changing ---------- */
  // what Perforce would have of them: the revision, by whom, how many days ago, with which words, and the values that were others then
  const BEFORE = { effect: [['7', 'Kim', 3, 'Trail reads better at night', { width: 2, length: 2.5 }], ['6', 'Ada', 9, 'First pass', { width: 1, length: 1.5, color: '#ffffff' }]], material: [['4', 'Sam', 5, 'Less worn, for the hero crate', { wear: 0.05, roughness: 0.3 }]] };
  const looks = new Map(), dirty = new Set(), REWORK = { effect: { width: 5.5, length: 6, color: '#7fd4ff' }, material: { tint: '#3f8f5a', roughness: 0.75, wear: 0.05 } };
  const kept_ = (source) => looks.get(source) || [], picturesOf = (source) => (shots[source] || kept_(source)).map((v) => v.pictures).reduce((a, b) => Object.assign(a, b), {});
  const known = (source) => (shots[source] ? shots[source].map((v) => ({ id: v.id })) : kept_(source).map((v) => ({ id: v.id, kept: true, of: v.of, frames: v.frames, ...(v.reference ? { reference: true } : {}) })));
  function withLooks(source, html, stay) { // the page of now, with the kept ones as versions beside it
    if (!kept_(source).length && !dirty.has(source)) return html;
    html = html.replace(/(<script type="application\/json" id="rk-config">)([\s\S]*?)(<\/script>)/, (_, a, c, z) => {
      const cfg = JSON.parse(c);
      if (dirty.has(source)) for (const [k, v] of Object.entries(REWORK[source])) cfg.tokens[k] = cfg.tokens[k].replace(/(^|\s)=\S+/, `$1=${v}`);
      for (const v of kept_(source)) { cfg.options.push({ id: v.id, label: v.label, summary: v.summary, tokens: v.tokens, ...(source === 'sound' ? {} : { template: 'view' }) }); if (v.sound) cfg.data.sounds[v.id] = v.sound; }
      return a + JSON.stringify(cfg).replace(/</g, '\\u003c') + z;
    });
    return dress(html, { shots: picturesOf(source), versions: known(source), show: stay || (source === 'pair' ? 'first' : 'today'), place: spot, earlier: !!BEFORE[source], differs: !!BEFORE[source], opens: source === 'data', stands: ['effect', 'model', 'animation', 'material'].includes(source), even: ['effect', 'model', 'animation', 'material'].includes(source), fps: setups[source]?.fps || 60 });
  }
  // so that the drawing itself is timed too, where it doesn't wait for the page
  const drawn = async (cam, tokens, f) => { if (at === 'effect' || at === 'screen') { const cv = await moment(cam, tokens, f); return () => cv; } return () => RKThings.see(setups[at].source, cam, f, setups[at].frames, tokens); };
  let bringing = []; // the frames of a reference, as they come
  let stopped = false, spot = null; // spot: the camera and the frame that the page is on, for the next one
  async function keep(all, label, round, words) { // every camera and frame, one picture at a time, as Unreal does it
    const source = at, s = setups[source], mine = kept_(source).filter((x) => !round || x.round !== round); stopped = false; await ready;
    for (const v of all) {
      const id = 'kept-' + (++takes), x = { id, label: all.length > 1 || source === 'pair' ? `${label} · ${v.label}` : label, summary: words || 'How it was a moment ago.', tokens: { ...v.tokens }, pictures: {}, frames: 1, of: source === 'pair' ? v.from || v.id : '', round };
      if (source === 'sound') { x.sound = RKScreens.url(RKScreens.sound(v.tokens)); x.tokens['snd-sound'] = id; } else {
        x.frames = source === 'screen' && !v.tokens.animation ? 1 : s.frames; const n = x.frames * s.cameras.length; let i = 0;
        await row(async (take) => { for (const c of s.cameras) for (let f = 0; f < x.frames; f++) {
          if (stopped || at !== source) return;
          if (i % 5 === 0) say({ is: 'capture', text: `Picture ${i + 1} of ${n}`, part: i / n }); if (i++ % 4 === 0) await sleep(0); // the page says in between where it is, and may press Stop
          x.pictures[`${c.id}-${id}-${String(f).padStart(3, '0')}`] = take(await drawn(c.id, v.tokens, f));
        } });
        if (stopped || at !== source) return false;
      }
      mine.push(x);
    }
    looks.set(source, mine); say({ is: 'capture', done: true }); openAlone(source, all[0].id); if (room?.hosting) for (const id of room.mates.keys()) give(id);
    return true;
  }
  const about = () => (room?.host ? { host: room.host, me: room.name, store: 'try-with-' + room.host } : {});
  const dress = (html, info) => html.replace(/(<script>window\.RK_WINDOW=[^\n]*?;)(<\/script>)/, (_, a, z) => a + 'Object.assign(RK_WINDOW,' + JSON.stringify(info) + ');' + z);
  const pageOf = (source) => (source === 'sound' ? P.sound.replace('RK-SOUND', () => RKScreens.url(RKScreens.sound({}))) : P[source]);
  const openAlone = (source, stay) => { if (['sound', 'screen', 'text'].includes(source)) idle(); if (source === 'data') setTimeout(() => { look(); idle(); }, 0); show(source, withTeam(source, withLooks(source, dress(pageOf(source), { ...about(), earlier: !!BEFORE[source] && !room?.host, differs: !!BEFORE[source] && !room?.host, opens: source === 'data' && !room?.host }), stay))); look(); };
  const gamePage = (which) => P[which].replace(/(<script type="application\/json" id="rk-config">)([\s\S]*?)(<\/script>)/, (_, a, c, z) => { const cfg = JSON.parse(c); cfg.loop = setups[which].frames / 60; cfg.options = shots[which].map((v) => ({ id: v.id, label: v.label, summary: v.summary, tokens: v.tokens, template: 'view' })); return a + JSON.stringify(cfg).replace(/</g, '\\u003c') + z; });
  function openGame(which = 'game') {
    const info = { shots: picturesOf(which), versions: known(which), frames: setups[which].frames, show: room?.host ? null : shots[which][shots[which].length - 1].id, ...about() };
    show(which, withTeam(which, dress(gamePage(which), info)));
  }

  /* ---------- two people: in Unreal two editors connect over the network, here two windows of one browser ---------- */
  let room = null; // { ch, code, name, hosting, mates: Map(id -> name), up: Set, host, me, web: Map(id -> line) }
  const post = (m) => { if (!room) return; const line = room.web.get(m.to); if (line) return line.send(m); room.ch.postMessage({ ...m, from: room.me }); if (!m.to) for (const l of room.web.values()) l.send(m); };
  const people = () => say({ is: 'people', names: room ? (room.hosting ? [...room.mates.values()] : room.host ? [room.host] : []) : [], open: !!room?.hosting });
  function enter(code, name, hosting) {
    leave();
    room = { ch: new BroadcastChannel('rk-try-' + code), code, name, hosting, mates: new Map(), up: new Set(), web: new Map(), host: '', me: Math.random().toString(36).slice(2, 9) };
    room.ch.onmessage = (e) => { const m = e.data; if (!room || (m.to && m.to !== room.me)) return; const f = (hosting ? HOST : GUEST)[m.k]; if (f && (hosting || !room.boss || m.from === room.boss)) f(m); };
  }
  function leave() { if (!room) return; const r = room; post({ k: 'bye' }); room = null; setTimeout(() => r.ch.close(), 50); }
  const bytesOf = (url) => Uint8Array.from(atob(url.split(',')[1]), (c) => c.charCodeAt(0));
  async function giveBrowser(id) { // it has no editor to make the page: it gets the page, and the pictures after it
    const line = room.web.get(id), all = picturesOf(at), game = !!shots[at];
    const info = { host: room.name, me: room.mates.get(id), web: true, remote: true, store: 'try-with-' + room.name, ...(known(at).length ? { shots: Object.fromEntries(Object.keys(all).map((k) => [k, k])), versions: known(at), frames: setups[at].frames } : {}) };
    const html = dress(game ? gamePage(at) : withLooks(at, pageOf(at)), info).replace('/*RK-KIT*/', () => KIT);
    line.sendFile('html', new Uint8Array(await new Response(new Response(html).body.pipeThrough(new CompressionStream('deflate'))).arrayBuffer()));
    for (const [k, url] of Object.entries(all)) { line.sendFile('game:' + k, bytesOf(url)); await sleep(2); }
  }
  const give = (to) => room.web.has(to) ? giveBrowser(to) : post({ to, k: 'review', name: room.name, at, versions: shots[at] || [], frames: setups[at].frames, looks: kept_(at), dirty: dirty.has(at) });
  const taken = (name) => [room.name, ...room.mates.values()].some((n) => n.toLowerCase() === name.toLowerCase()), why = (name) => `${name} is already in this review. Join with another name, like ${name} 2.`;
  let asked = []; // pictures for browsers
  const ids = new Map(); // a guest's letters -> the number the page knows them by
  const HOST = {
    bytes(m) { // a browser at the other end, with the same words and the same lock as Unreal's own
      let line = room.web.get(m.from) || room.calls?.get(m.from);
      if (!line) {
        const id = m.from, ch = room.ch, sock = { send: (data) => ch.postMessage({ to: id, k: 'bytes', data }), close() { ch.postMessage({ to: id, k: 'hang' }); } };
        line = RKJoin.Line(sock, RKJoin.readCode(room.code).key, { up() {}, down() { if (room) HOST.bye({ from: id }); },
          message(x) {
            if (x.k === 'hi') { if (taken(x.name)) return line.send({ k: 'no', why: why(x.name) }); line.send({ k: 'hi', name: room.name }); room.web.set(id, line); HOST.knock({ from: id, name: x.name }); } else if (x.k === 'shoot') { asked = asked.filter((y) => y.to !== id).concat(x.shots.map((y) => ({ ...y, to: id }))); work(); } else HOST[x.k]?.({ ...x, from: id });
          },
          file(name, data, last) { const f = (line.file ||= []); f.push(data); if (last) { line.file = null; if (name === 'sent') HOST.sent({ name: room.mates.get(id) }); } } }, true);
        (room.calls ||= new Map()).set(id, line); sock.onopen(); line.sock = sock;
      }
      line.sock.onmessage({ data: m.data });
    },
    hang(m) { (room.web.get(m.from) || room.calls?.get(m.from))?.sock.onclose(); },
    knock(m) {
      if (taken(m.name)) return post({ to: m.from, k: 'no', why: why(m.name) });
      room.mates.set(m.from, m.name); ids.set(m.from, ids.size + 1); give(m.from); people();
    },
    fresh(m) { if (room.mates.has(m.from) && at !== 'home') { room.up.add(m.from); say({ is: 'live', do: 'join', id: ids.get(m.from), hosting: true }); } },
    page(m) { if (room.up.has(m.from)) say({ is: 'live', do: 'got', id: ids.get(m.from), s: m.s }); },
    sent(m) { say2(`${m.name} sent feedback. In Unreal it's in the project's ReviewKit folder.`); },
    bye(m) { room.web.delete(m.from); room.calls?.delete(m.from); if (room.mates.delete(m.from)) { room.up.delete(m.from); say({ is: 'live', do: 'gone', id: ids.get(m.from) }); people(); } },
  };
  const GUEST = {
    no(m) { leave(); say2(m.why); homeState(); },
    review(m) { room.boss = m.from; room.host = m.name; if (shots[m.at]) { shots[m.at].splice(0, 99, ...m.versions); setups[m.at].frames = m.frames; } looks.set(m.at, m.looks || []); dirty[m.dirty ? 'add' : 'delete'](m.at); if (shots[m.at]) openGame(m.at); else openAlone(m.at in setups ? m.at : 'effect'); },
    again() { greet(); },
    page(m) { say({ is: 'live', do: 'got', id: 0, s: m.s }); },
    bye(m) { const n = room.host; if (!n) return; room.ch.close(); room = null; say({ is: 'live', do: 'gone', id: 0 }); people(); say2(`${n} ended the live review. Your notes are kept.`); },
  };
  function greet() { say({ is: 'live', do: 'join', id: 0, hosting: false }); post({ k: 'fresh' }); }
  addEventListener('pagehide', leave);

  /* ---------- what the window asks, as review_window/session.py and home.py answer it ---------- */
  const shot = async (x) => { const cv = await moment(x.camera, x.values, x.frame); say({ is: 'shot', option: x.option, vals: x.vals, camera: x.camera, frame: x.frame, src: cv.toDataURL('image/webp', 0.9) }); return cv; };
  let running = false, takes = 0;
  async function work() {
    if (running) return; running = true; await ready;
    while (want || queue.length || asked.length) {
      if (want) { const m = want; want = null; if (!alone()) continue; const s = setups[at], cam = m.cameras.length === 1 ? m.cameras[0] : s.cameras[0].id; paint(0, await moment(cam, m.values, m.frame), s.cameras.find((c) => c.id === cam).name); } else if (queue.length) await shot(queue.shift()); else {
        const x = asked.shift(), cv = await moment(x.camera, x.values, x.frame); room?.web.get(x.to)?.sendFile('shot:' + x.n, bytesOf(cv.toDataURL('image/jpeg', 0.85)));
      }
    }
    running = false;
  }
  const ask = (title, text) => new Promise((done) => { const d = $('ask'); d.querySelector('h2').textContent = title; d.querySelector('p').textContent = text; d.returnValue = 'no'; d.onclose = () => done(d.returnValue === 'yes'); d.showModal(); });
  // How many particles the trail would have, by its parts: the real window asks Unreal. The trail is a strip of points, and the sparks are there from the hit on
  const particles = (v, f) => { const hit = 9 + Math.round((400 - Math.min(800, v.speed)) / 60), t = f - hit; return { Tracer: f < hit ? Math.max(1, Math.round(v.length * 8)) : 0, Sparks: t >= 0 ? Math.round(90 * v.bright * Math.max(0, 1 - t / 18)) : 0, Smoke: Math.round(v.smoke * 120 * Math.min(1, f / 8)) }; };
  const cost = (m, n, whole) => at === 'effect' && say({ is: 'cost', option: m.option, vals: m.vals, whole, limit: 150, frames: Object.fromEntries(Array.from({ length: n }, (_, f) => [f, particles(Object.assign({}, today, m.values), f)])) });
  let costs = null;
  const on = {
    cost: () => costs && cost(costs, setups.effect.frames, true),
    'home:hello': () => homeState(),
    'home:selected': () => { if (!selected) return homeState(); given = false; kept(selected); openAlone(selected); },
    'home:open': (m) => (given = false, shots[m.id] ? openGame(m.id) : openAlone(m.id)),
    'home:team': (m) => (given = true, shots[m.id] ? openGame(m.id) : openAlone(m.id)),
    'home:several': () => say({ is: 'several', things: CHANGED.map((id) => ({ source: setups[id].source, asset: id, name: setups[id].name, of: '' })), more: 0, left: 1, name: 'Changelist 4812', me: ME(), to: 'Kim', names: ['Kim', 'Sam'], tracker: true, control: 'Perforce', submit: true, shared: false }),
    'home:handall': (m) => {
      name = String(m.me || name).trim(); const steps = stepsOf(m.to, name), to = steps.flat(), ids = m.which.map((n) => CHANGED[n]), id = 'own-' + Date.now();
      if (!to.length) return say2('Write the name of someone else who should look at it.');
      ids.forEach((source, i) => { const x = { from: name, to, steps, note: m.note, task: m.task || '', checks: { bad: [], warn: [], count: 1 }, state: 'open', at: Date.now(), round: 1, answers: {}, history: [], batch: { id, name: m.called || ids.length + ' together', n: i + 1, of: ids.length } }; team.set(source, x); setTimeout(() => later(source, x), i * 1500); });
      homeState(); say({ is: 'handing', done: true, wrong: [] }); say2(`${ids.length} handed over to ${steps.map(and).join(', then ')}. In Unreal they're submitted with the project's files. Here a made-up colleague answers in a moment.`);
    },
    result: () => say2('In Unreal this opens the page of that run.'),
    back: () => {}, // its viewport has no camera to fly
    openit: () => say2('In Unreal this opens it in its own editor.'),
    beside: (m) => { doc[at] = m.doc; if (shots[m.id]) openGame(m.id); else openAlone(m.id); },
    'home:latest': () => { homeState(); say2('Up to date.'); },
    hand: (m) => { doc[at] = m.doc; const x = here(at); say({ is: 'hand', me: ME(), names: ['Kim', 'Sam'], to: askedOf(x), round: x ? x.round + (Object.keys(x.answers).length ? 1 : 0) : 1, control: 'Perforce', shared: false, submit: true, carry: ['game', 'moment', 'text', 'level'].includes(at) || dirty.has(at) || !CHANGED.includes(at) ? null : { n: 1, size: 1.8 * 1048576, on: true }, pictures: ['game', 'moment', 'data', 'text'].includes(at) ? 0 : at === 'sound' ? 1 : setups[at].frames * setups[at].cameras.length, along: dirty.has(at), dirty: dirty.has(at), kept: kept_(at).length, task: x?.task || '', tracker: true, chat: false, checks: checksOf(), warn: dirty.has(at) ? [`${setups[at].name} has changes that nobody saved. Send pictures along, or save first.`] : [], stop: false, state: x ? wordsOf(x) : '', open: !!x && x.state !== 'closed' }); },
    handed: async (m) => {
      name = String(m.name || name).trim(); const steps = stepsOf(m.to, name), to = steps.flat();
      if (!to.length) return say2('Write the name of someone else who should look at it.');
      const was = here(at), task = /^[\w#][\w\-#/.:]*$/.test(m.task || '') ? m.task : '', next = was && Object.keys(was.answers).length, x = { from: name, to, steps, note: m.note, task, checks: checksOf(), state: 'open', at: Date.now(), round: was ? was.round + (next ? 1 : 0) : 1, answers: next || !was ? {} : was.answers, history: was ? was.history : [] };
      if (next) { x.history = [...was.history, { round: was.round, date: new Date(was.at).toISOString(), reviewers: Object.keys(was.answers), approval: Object.values(was.answers)[0].approval, overall: Object.values(was.answers).map((d) => d.overall).join('\n'), message: m.note, openOnly: true }]; doc[at] = null; }
      if (m.along?.length && !await keep(m.along, 'Round ' + x.round, x.round)) return;
      const source = at; team.set(source, x); if (shots[source]) openGame(source); else openAlone(source); setTimeout(() => say2(`Handed over to ${steps.map(and).join(', then ')}. In Unreal it's submitted with the project's files. Here a made-up colleague answers in a moment.`), 900); later(source, x);
    },
    closed: () => { const x = team.get(at); if (x) { x.state = 'closed'; teamState(); say2('Closed.'); } },
    check: () => say({ is: 'checks', checks: checksOf() }),
    line: () => { const x = here(at), said = x ? Object.keys(x.answers) : []; say({ is: 'line', line: !x ? '' : mates(x).length < 2 ? lineOf(x) : [`${x.batch.name}: ${mates(x).length} assets, ${mates(x).filter(([, o]) => stateOf(o) === 'approved').length} approved`].concat(mates(x).map(([id, o]) => '  ' + lineOf(o, id))).join('\n'), asking: !!said.length }); if (said.length) setTimeout(() => say({ is: 'sent', told: said.map((n) => `${n}'s answer was submitted to Perforce by ${n.toLowerCase()}.lee.`).concat('In Unreal your source control is asked. Here it is only an example.') }), 600); },
    'home:name': (m) => { name = m.name.trim() || name; homeState(); },
    'home:speak': (m) => { plain = m.english; show('home', P.home); },
    'home:overview': () => say2('In Unreal this writes one web page with all of them, for producers: what waits, for whom, since when.'),
    came: () => say({ is: 'came', files: [] }),
    'home:catch': (m) => { if (m.moment) { if (waiting?.moment) return count(); waiting = { moment: m.moment }; if (playing) { look(); idle(); homeState(); return count(); } return play(true); } waiting = { tokens: today }; if (playing) { look(); homeState(); } else play(true); },
    'home:texts': () => say({ is: 'texts', texts: ['Docs/bullet-trail.md'] }),
    'home:file': (m) => { if (!/bullet-trail\.md$/.test(m.path)) return say2('Here there is only one text: Docs/bullet-trail.md. In Unreal it is any Markdown or text file of the project.'); kept('text'); openAlone('text'); },
    'home:check': () => say2('In Unreal this tries everything the window needs, for about a minute, and writes a short report.'),
    'home:stop': () => { waiting = null; look(); homeState(); },
    'home:join': (m) => {
      const code = String(m.code || '').trim().replace(/^.*#/, '');
      if (!/^RKU-/.test(code)) return say2("That isn't a live review code. It starts with RKU-.");
      waiting = null; enter(code, m.name, false); post({ k: 'knock', name: m.name }); homeState(); const mine = room;
      setTimeout(() => { if (room === mine && !room.host) { leave(); say2('Nobody answered. Here the two windows have to be in the same browser on one computer. In Unreal it works between two computers.'); homeState(); } }, 4000);
    },
    record: (m) => { const wav = RKScreens.sound(m.values); say({ is: 'heard', key: m.key, name: 'values-' + (++takes), data: RKScreens.url(wav) }); if (room) for (const l of room.web.values()) l.sendFile('heard:' + m.key, wav); },
    hello: () => {
      say({ is: 'ready', text: `${shots[at] ? 'Shots from the game' : at === 'sound' || at === 'text' ? 'From the project' : at === 'screen' ? 'Drawn by Unreal' : at === 'data' ? 'The game has these values at once' : 'Live in the viewport'}. Nothing in your project has changed` });
      if (room?.hosting) { room.up.clear(); post({ k: 'again' }); } else if (room?.host) greet();
      say({ is: 'dirty', on: dirty.has(at) }); people(); teamState(); if (here(at) && !theirs()) for (const [n, d] of Object.entries(here(at).answers)) say({ is: 'open', doc: d, name: n });
    },
    invite: (m) => {
      if (!room) enter('RKU-' + btoa(String.fromCharCode(1, 0, 0, ...crypto.getRandomValues(new Uint8Array(16)), 0, 0, 0, 0, 0, 0)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''), m.name, true);
      say({ is: 'invite', code: room.code, links: [location.href.split('#')[0] + '#' + room.code], me: room.name }); people();
      $('hint').textContent = 'To try it here, open the link in a second window of this browser, beside this one. In Unreal it works between two computers.';
    },
    leave: () => { leave(); people(); },
    live: (m) => { if (room) post({ to: room.hosting ? [...ids].find(([, n]) => n === m.id)?.[0] : room.boss, k: 'page', s: m.s }); },
    restore: () => { if (doc[at]) say({ is: 'open', doc: doc[at], name: 'the editor' }); },
    keep: (m) => { doc[at] = m.doc; },
    remove: (m) => { const x = reviews.find((r) => r.id === m.id); if (!x) return; gone.set(m.id, x); reviews = reviews.filter((r) => r !== x); homeState(); say({ is: 'removed', id: m.id, name: x.name }); },
    unremove: (m) => { if (gone.has(m.id)) { reviews.unshift(gone.get(m.id)); gone.delete(m.id); homeState(); } },
    home: (m) => { spot = null; doc[at] = m.doc; waiting = null; leave(); show('home', P.home); look(); },
    'data:at': (m) => { tuned = m.values; if (!playing) idle(); },
    'data:fresh': () => {},
    graphs: () => {},
    facts: () => {},
    layout: () => {},
    fresh: () => say({ is: 'forget' }),
    spot: () => say2('In Unreal, where you stand in the viewport becomes one more picture to note on, and whoever reads the note can go there.'),
    reference: (m) => {
      if (!m.at) bringing = []; bringing.push(m.data); if (bringing.length < m.of) return;
      const id = 'kept-' + (++takes), x = { id, label: m.label || 'Reference', summary: 'A reference, and not from Unreal.', tokens: { ...m.tokens }, frames: bringing.length, reference: true, of: at === 'pair' ? m.version : '', pictures: Object.fromEntries(bringing.map((d, f) => [`reference-${id}-${String(f).padStart(3, '0')}`, d])) };
      doc[at] = m.doc; looks.set(at, [...kept_(at), x]); openAlone(at, m.version); if (room?.hosting) for (const k of room.mates.keys()) give(k);
      setTimeout(() => say2(`${x.label} is beside it now. Press S for side by side, W to wipe across, or L to lay one over the other.`), 900);
    },
    even: () => say2('In Unreal, it also stands in a room of its own, under a clear, a cloudy and an overcast sky that are the same on every computer.'),
    place: () => say2('In Unreal, it also stands where you are in the viewport, in the light there, on the same frame and seen from the same side.'),
    under: () => say2('In Unreal, the viewport goes to where this note was made, and what is under it is selected.'),
    earlier: async (m) => {
      const all = BEFORE[at] || [], x = all.find((e) => e[0] === m.id), day = (n) => new Date(Date.now() - n * 864e5).toISOString();
      if (!x) return say({ is: 'earlier', with: 'Perforce', version: m.version, list: all.map(([id, by, days, words]) => ({ id, name: '#' + id, by, when: day(days), words })) });
      if (m.differ) return say2(`In Unreal, its own window opens with what is different between ${m.name} and today.`);
      doc[at] = m.doc; const now = setups[at].values.reduce((o, v) => { o[v.name.split('.').pop().toLowerCase()] = v.value; return o; }, {}), cfg = JSON.parse(/<script type="application\/json" id="rk-config">([\s\S]*?)<\/script>/.exec(pageOf(at))[1]);
      const tokens = Object.fromEntries(Object.keys(cfg.tokens).filter((k) => k in now).map((k) => [k, x[4][k] ?? now[k]]));
      if (await keep([{ id: m.version, label: m.label, tokens }], m.label, undefined, m.words)) setTimeout(() => say2(`${m.label} is beside today's now, on the same frame and camera.`), 900);
    },
    look: async (m) => { if (!m.versions.length || kept_(at).some((x) => x.id === m.versions[0].id)) return say2('This one is kept already. Choose another version to keep.'); doc[at] = m.doc; const label = 'Kept ' + new Date().toTimeString().slice(0, 5); if (await keep(m.versions, label)) setTimeout(() => say2(`${label} stays as it is. ${REWORK[at] ? 'Now press Change the asset, above the viewport, and compare' : 'Go on working: the others show how it is now'}.`), 900); },
    stop: () => { stopped = true; },
    at: (m) => { costs = m; cost(m, m.frame + 1); spot = { screen: m.cameras.length === 1 ? m.cameras[0] : 'all', ...(m.playing ? {} : { t: (m.frame + 0.5) / setups[at].fps }) }; if (alone() && !playing) { want = m; queue = []; work(); } },
    shoot: (m) => { queue = m.shots; work(); },
    'moment:catch': () => { if (waiting?.moment) return count(); waiting = { moment: setups.moment.frames / 60 }; if (playing) return count(); say({ is: 'count', left: null }); play(true); },
    catch: (m) => { waiting = { tokens: m.values, label: m.label }; say({ is: 'caught', text: 'Press Fire: the next shot is caught with these values', kind: 'on' }); if (!playing) play(true); else look(); },
    settings: () => { const s = setups[at]; say({ is: 'settings', source: s.source, flat: s.source === 'sound', longest: 30, frames: s.frames, fps: s.fps, path: null, cameras: s.cameras, hint: s.values.length ? `Values come from the ${{ material: 'material', sound: 'sound', screen: 'screen' }[s.source] || 'effect'} by themselves.` : 'In Unreal you can add a value of another asset here.',
      values: s.values.map((v) => ({ ...v, shown: String(v.value) })), kept: kept_(at).map((x) => ({ id: x.id, label: x.label, summary: x.summary })) }); },
    setup: (m) => { const now = kept_(at), left = now.filter((x) => m.kept.some((k) => k.id === x.id)).map((x) => ({ ...x, label: m.kept.find((k) => k.id === x.id).label || x.label })); if (JSON.stringify(left.map((x) => x.label)) !== JSON.stringify(now.map((x) => x.label))) { looks.set(at, left); return openAlone(at); } say2('Unreal would save that and open the review again. This stand-in keeps its own cameras and values.'); },
    sent: (m) => { doc[at] = m.doc; const x = theirs(); if (x) { x.answers[ME()] = { ...m.doc, approval: m.doc.approval || null }; x.at = Date.now(); if (m.all) for (const [, o] of mates(x)) if (waits(o)) { o.answers[ME()] = { approval: m.doc.approval || null }; o.at = Date.now(); } teamState(); return say2(`Sent to ${x.from}. In Unreal it's submitted, and ${x.from} finds it there.`); } const r = reviews.find((x) => x.id === at); if (r) r.sent = 1; if (room?.host) { post({ to: room.boss, k: 'sent', name: room.name }); return say2(`Sent to ${room.host}.`); } say2(`Sent. In Unreal it's in the project's ReviewKit folder. Apply writes its values into the project.`); },
    save: (m) => { const a = document.createElement('a'); a.href = 'data:application/octet-stream;base64,' + m.data; a.download = m.name; a.click(); },
    share: () => say2('Unreal would write one web page with every frame from every camera into the ReviewKit folder. The bullet trail example in the gallery is such a page.'),
    apply: async (m) => {
      if (at === 'text') {
        const n = m.texts[0].edits; if (!n) return say2('There is no edit to write yet. Strike, replace or add something first; comments go with Send.');
        if (await ask('Apply', `Write your ${n} edit${n === 1 ? '' : 's'} into Docs/bullet-trail.md?\n\nNothing else in it changes.`)) say2(`Your ${n} edit${n === 1 ? ' is' : 's are'} in bullet-trail.md. Send tells the others.`);
        return;
      }
      const v = m.versions.find((x) => x.id === m.pick); if (!v) return say2('Choose a version first, then apply it.');
      const was = at === 'game' ? today : m.versions[0].base, changed = Object.keys(was).filter((k) => !['lod', 'animation', 'behind'].includes(k) && String(v.tokens[k]) !== String(was[k])); // some are only for looking
      if (!changed.length) return say2(`${v.label} has the same values as today, so there is nothing to change.`);
      const yes = await ask('Apply', `Put the values of ${v.label} into the project?\n\n${changed.map((k) => `${k[0].toUpperCase() + k.slice(1).replace(/^Snd-gain/, 'Volume').replace(/^Snd-rate/, 'Pitch').replace(/-/g, ' ')}: ${v.tokens[k]}, was ${was[k]}`).join('\n')}\n\nIt is one undo step. Nothing is saved until you save.`);
      if (yes) say2(`${v.label} is in the project, as one undo step. Save when you're happy with it.`);
    },
  };
  $('rework').onclick = () => { const source = at, s = setups[source]; dirty[dirty.has(source) ? 'delete' : 'add'](source); for (const v of s.values) { const k = v.name.split('.').pop().toLowerCase(), to = REWORK[source][k]; if (to != null) { v.was = v.was ?? v.value; v.value = dirty.has(source) ? to : v.was; } } openAlone(source); if (room?.hosting) for (const id of room.mates.keys()) give(id); setTimeout(() => say2(dirty.has(source) ? `${s.name} was changed in the project, and nobody saved it.` : `${s.name} is as it was.`), 900); };
  $('play').onclick = () => play(!playing); $('fire').onclick = fire;
  for (const source of CONTENT) {
    const b = document.createElement('button'); b.type = 'button'; b.className = 'asset'; b.dataset.source = source; b.append(document.createElement('i'), setups[source].name);
    b.onclick = (e) => { // as in Unreal: with Ctrl or Shift the second one joins the first
      const more = (e.ctrlKey || e.metaKey || e.shiftKey || matchMedia('(pointer:coarse)').matches) && PAIR.includes(source) && PAIR.includes(selected) && selected !== source;
      selected = more ? 'pair' : selected === source ? null : source; look(); if (at === 'home') homeState(); }; $('drawer').append(b);
  }
  $('drawer').append(Object.assign(document.createElement('small'), { textContent: 'Click any of them to review it: an effect, an animation, a model, a paint, a sound, a screen, or a Blueprint\'s values to change while you play. Ctrl+click the second paint to compare the two. In Unreal, nearly every other asset and the open level can be reviewed too.' }));
  spoken.onchange = () => { lang = spoken.value; plain = false; $('review').click(); };
  $('review').onclick = () => { waiting = null; leave(); show('home', P.home); look(); };
  look(); idle(); show('home', P.home);
})();
