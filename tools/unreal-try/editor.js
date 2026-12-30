/* A stand-in for Unreal's editor, to try the review window in a browser. The window on the right is the real one; what
   answers it here is this file instead of Unreal, with the bullet trail example's frames as the game. */
(() => {
  'use strict';
  const $ = (id) => document.getElementById(id), sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const P = JSON.parse($('pages').textContent), KIT = $('kit').textContent, setups = P.setups, SHOT = 4, LATE = 2; // Client 2 sees the shot two frames later
  const NAMES = { speed: 'speed', length: 'length', lead: 'lead', width: 'width', fade: 'fade', bright: 'bright', color: 'color', smoke: 'smoke', 'smoke-life': 'smoke-life' };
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
  const onScreen = [{ cv: $('view-1'), tag: $('tag-1') }, { cv: $('view-2'), tag: $('tag-2') }];
  function paint(i, from, name) { const g = onScreen[i].cv.getContext('2d'); g.drawImage(from, 0, 0, 1280, 720); onScreen[i].tag.textContent = name; }

  /* ---------- the window ---------- */
  const frame = $('window'); let at = 'home', seq = [], page = 0;
  const say = (m) => frame.contentWindow.postMessage({ rkGot: m }, '*');
  const BRIDGE = `<script>(function(){const was=console.log;console.log=function(t){if(String(t).slice(0,4)==='RKW ')parent.postMessage({rkw:String(t),page:PAGE},'*');else was.apply(console,arguments)};addEventListener('message',function(e){if(e.data&&e.data.rkGot&&window.RKLink)RKLink.got(e.data.rkGot)})})();<\/script>`;
  function show(name, html) { at = name; page++; seq = []; frame.srcdoc = html.replace('<head>', () => '<head>' + BRIDGE.replace('PAGE', page)).replace('/*RK-KIT*/', () => KIT); }
  const pieces = new Map();
  addEventListener('message', (e) => {
    if (e.source !== frame.contentWindow || !e.data?.rkw || e.data.page !== page) return;
    const m = /^RKW (\d+) (\d+) (\d+) ([\s\S]*)$/.exec(e.data.rkw), have = pieces.get(m[1]) || []; have[+m[2]] = m[4]; pieces.set(m[1], have);
    if (Object.keys(have).length < +m[3]) return;
    pieces.delete(m[1]); const msg = JSON.parse(have.join('')); (on[at + ':' + msg.is] || on[msg.is] || (() => {}))(msg);
  });
  setInterval(() => say({ is: 'beat' }), 2000);

  /* ---------- the editor ---------- */
  let selected = true, playing = false, waiting = null, busy = false, want = null, queue = [], doc = {}, reviews = [];
  const versions = []; // shots caught in the game: { id, label, summary, tokens, pictures }
  function homeState() {
    say({ is: 'home', selected: selected && !playing ? { name: 'NS_BulletTrail', source: 'effect' } : null, game: playing ? 'The game is running: 2 players and a server' : '', waiting: !!waiting,
      heard: playing && fired ? [{ asset: '/Game/FX/NS_BulletTrail', name: 'NS_BulletTrail' }] : [], reviews });
  }
  function kept(source, more) { reviews = reviews.filter((r) => r.source !== source); reviews.unshift({ id: source, name: 'NS_BulletTrail', source, versions: 0, sent: 0, at: Math.round(Date.now() / 1000), ...more }); }
  function look() {
    $('split').dataset.two = playing; $('play').textContent = playing ? 'Stop' : 'Play'; $('play').setAttribute('aria-pressed', playing); $('fire').hidden = !playing;
    $('asset').setAttribute('aria-pressed', selected); $('hint').textContent = playing ? (waiting ? 'Fire. The shot is caught on both screens.' : 'Two clients and a server are running. Press Fire.') : 'The viewport';
  }
  function say2(text) { say({ is: 'say', text, ms: 9000 }); }
  let fired = false;
  async function play(go) {
    if (busy) return;
    playing = go; fired = false; if (!go) waiting = null; look(); await idle(); if (at === 'home') homeState(); else if (!go) say({ is: 'caught', text: 'Shots from the game', kind: 'on' });
  }
  async function idle() { await ready; paint(0, await see('shooter', today, 0), playing ? 'Client 1' : 'Perspective'); if (playing) paint(1, await see('target', today, 0), 'Client 2'); }
  async function fire() {
    if (busy || !playing) return;
    busy = true; fired = true; $('fire').disabled = true;
    if (waiting) await caught(); else {
      for (let f = SHOT; f < 33; f++) { const a = await see('shooter', today, f); paint(0, a, 'Client 1'); paint(1, await see('target', today, f - LATE), 'Client 2'); }
      await idle(); if (at === 'home') homeState();
    }
    busy = false; $('fire').disabled = false;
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
    kept('game', { versions: versions.length }); await idle(); look(); openGame();
  }
  function openGame() {
    const shots = Object.assign({}, ...versions.map((v) => v.pictures)), info = { shots, versions: versions.map((v) => ({ id: v.id })), show: versions[versions.length - 1].id };
    const html = P.game.replace(/(<script type="application\/json" id="rk-config">)([\s\S]*?)(<\/script>)/, (_, a, c, z) => { const cfg = JSON.parse(c); cfg.options = versions.map((v) => ({ id: v.id, label: v.label, summary: v.summary, tokens: v.tokens, template: 'view' })); return a + JSON.stringify(cfg).replace(/</g, '\\u003c') + z; })
      .replace(/(<script>window\.RK_UNREAL=[^\n]*?;)(<\/script>)/, (_, a, z) => a + 'Object.assign(RK_UNREAL,' + JSON.stringify(info) + ');' + z);
    show('game', html);
  }

  /* ---------- what the window asks, as review_window/session.py and home.py answer it ---------- */
  const shot = async (x) => { const cv = await see(VIEW[x.camera], x.values, x.frame); say({ is: 'shot', option: x.option, vals: x.vals, camera: x.camera, frame: x.frame, src: cv.toDataURL('image/webp', 0.9) }); return cv; };
  let running = false;
  async function work() {
    if (running) return; running = true; await ready;
    while (want || queue.length) {
      if (want) { const m = want; want = null; const cam = m.cameras.length === 1 ? m.cameras[0] : 'shooter'; paint(0, await see(VIEW[cam], m.values, m.frame), setups.effect.cameras.find((c) => c.id === cam).name); } else await shot(queue.shift());
    }
    running = false;
  }
  const ask = (title, text) => new Promise((done) => { const d = $('ask'); d.querySelector('h2').textContent = title; d.querySelector('p').textContent = text; d.returnValue = 'no'; d.onclose = () => done(d.returnValue === 'yes'); d.showModal(); });
  const on = {
    'home:hello': () => homeState(),
    'home:selected': () => { kept('effect'); show('effect', P.effect); },
    'home:open': (m) => (m.id === 'game' ? openGame() : show('effect', P.effect)),
    'home:catch': () => { waiting = { tokens: today }; if (playing) { look(); homeState(); } else play(true); },
    'home:check': () => say2('In Unreal this tries everything the window needs, for about a minute, and writes a short report.'),
    'home:stop': () => { waiting = null; look(); homeState(); },
    hello: () => say({ is: 'ready', text: `${at === 'game' ? 'Shots from the game' : 'Live in the viewport'}. Nothing in your project has changed` }),
    restore: () => { if (doc[at]) say({ is: 'open', doc: doc[at], name: 'the editor' }); },
    keep: (m) => { doc[at] = m.doc; },
    home: (m) => { doc[at] = m.doc; waiting = null; show('home', P.home); look(); },
    at: (m) => { if (at === 'effect' && !playing) { want = m; queue = []; work(); } },
    shoot: (m) => { queue = m.shots; work(); },
    catch: (m) => { waiting = { tokens: m.values, label: m.label }; say({ is: 'caught', text: 'Press Fire: the next shot is caught with these values', kind: 'on' }); if (!playing) play(true); else look(); },
    settings: () => { const s = setups[at]; say({ is: 'settings', source: s.source, frames: s.frames, fps: s.fps, path: null, cameras: s.cameras, hint: 'Values come from the effect by themselves.',
      values: s.values.map((v) => ({ ...v, shown: String(v.value) })) }); },
    setup: () => say2('Unreal would save that and open the review again. This stand-in keeps its own cameras and values.'),
    sent: (m) => { doc[at] = m.doc; const r = reviews.find((x) => x.id === at); if (r) r.sent = 1; say2(`Sent. In Unreal it's in the project's ReviewKit folder. Apply writes its values into the project.`); },
    save: (m) => { const a = document.createElement('a'); a.href = 'data:application/octet-stream;base64,' + m.data; a.download = m.name; a.click(); },
    share: () => say2('Unreal would write one web page with every frame from every camera into the ReviewKit folder. The bullet trail example in the gallery is such a page.'),
    apply: async (m) => {
      const v = m.versions.find((x) => x.id === m.pick); if (!v) return say2('Choose a version first, then apply it.');
      const base = m.versions[0].base, changed = Object.keys(NAMES).filter((k) => String(v.tokens[k]) !== String(at === 'game' ? today[k] : base[k]));
      if (!changed.length) return say2(`${v.label} has the same values as today, so there is nothing to change.`);
      const yes = await ask('Apply', `Put the values of ${v.label} into the project?\n\n${changed.map((k) => `${k[0].toUpperCase() + k.slice(1).replace('-', ' ')}: ${v.tokens[k]}, was ${at === 'game' ? today[k] : base[k]}`).join('\n')}\n\nIt is one undo step. Nothing is saved until you save.`);
      if (yes) say2(`${v.label} is in the project, as one undo step. Save when you're happy with it.`);
    },
  };
  $('play').onclick = () => play(!playing); $('fire').onclick = fire;
  $('asset').onclick = () => { selected = !selected; look(); if (at === 'home') homeState(); };
  $('review').onclick = () => { waiting = null; show('home', P.home); look(); };
  look(); idle(); show('home', P.home);
})();
