/* BetterArtifacts runtime. Plain browser script, no dependencies.
 *
 * Declare tunable values once, read them every frame:
 *   const jump = ba.knob('player.jump', 12, { min: 4, max: 30, step: 0.5 });
 *   vy = -jump.v;
 *   const hero = ba.image('sprite.hero', 'assets/hero.png');   ctx.drawImage(hero.img, x, y);
 *   const sfx  = ba.sound('sfx.jump', 'assets/jump.wav');       sfx.play();
 *   ba.track('death');                                            // counted per variant in the Studio
 *
 * Value order: variant/tweak overrides > ba.tuning.json > default in code.
 * Without the dev server every knob simply returns its default (or window.__BA_BOOT__.tuning).
 */
(function () {
  'use strict';
  if (window.ba && window.ba.__runtime) return;

  var boot = window.__BA_BOOT__ || {};
  var tuning = Object.assign({}, boot.tuning || {});
  var overrides = Object.assign({}, boot.overrides || {});
  var knobs = {};
  var anyListeners = [];
  var inFrame = window.parent && window.parent !== window;
  var api = boot.api || null; // '/__ba/api' when served by `ba dev`

  function inferType(def, opts) {
    if (opts.type) return opts.type;
    if (opts.options) return 'choice';
    if (typeof def === 'number') return 'number';
    if (typeof def === 'boolean') return 'bool';
    if (typeof def === 'string' && /^#([0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(def)) return 'color';
    return 'text';
  }

  function resolve(id) {
    var k = knobs[id];
    if (Object.prototype.hasOwnProperty.call(overrides, id)) return overrides[id];
    if (Object.prototype.hasOwnProperty.call(tuning, id)) return tuning[id];
    return k ? k.spec.default : undefined;
  }

  function refresh(ids) {
    for (var i = 0; i < ids.length; i++) {
      var k = knobs[ids[i]];
      if (!k) continue;
      var next = resolve(ids[i]);
      if (next === k.value) continue;
      var prev = k.value;
      k.value = next;
      for (var j = 0; j < k.listeners.length; j++) safe(k.listeners[j], next, prev);
      for (var a = 0; a < anyListeners.length; a++) safe(anyListeners[a], ids[i], next, prev);
    }
  }

  function safe(fn, x, y, z) {
    try { fn(x, y, z); } catch (e) { console.error('[ba] listener error', e); }
  }

  var reportTimer = null;
  function scheduleReport() {
    clearTimeout(reportTimer);
    reportTimer = setTimeout(report, 150);
  }
  function registry() {
    var out = {};
    for (var id in knobs) out[id] = knobs[id].spec;
    return out;
  }
  function report() {
    var reg = registry();
    if (inFrame) window.parent.postMessage({ ba: 'registry', knobs: reg, values: values() }, '*');
    if (api && !boot.noReport) {
      fetch(api + '/registry', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ knobs: reg }),
      }).catch(function () {});
    }
  }

  function values() {
    var out = {};
    for (var id in knobs) out[id] = knobs[id].value;
    return out;
  }

  function knob(id, def, opts) {
    opts = opts || {};
    if (knobs[id]) return knobs[id].handle;
    var spec = { type: inferType(def, opts), default: def };
    ['min', 'max', 'step', 'options', 'group', 'note', 'label'].forEach(function (key) {
      if (opts[key] !== undefined) spec[key] = opts[key];
    });
    if (!spec.group && id.indexOf('.') > 0) spec.group = id.split('.')[0];
    var k = { spec: spec, value: undefined, listeners: [] };
    knobs[id] = k;
    k.value = resolve(id);
    var handle = {
      id: id,
      get v() { return k.value; },
      get value() { return k.value; },
      on: function (fn) { k.listeners.push(fn); return handle; },
    };
    k.handle = handle;
    scheduleReport();
    return handle;
  }

  function image(id, src, opts) {
    var h = knob(id, src, Object.assign({}, opts, { type: 'image' }));
    var img = new Image();
    img.src = h.v;
    h.img = img;
    h.on(function (v) { img.src = v; });
    return h;
  }

  function sound(id, src, opts) {
    opts = opts || {};
    var h = knob(id, src, Object.assign({}, opts, { type: 'audio' }));
    var cache = null;
    function load(v) { cache = new Audio(v); cache.preload = 'auto'; }
    load(h.v);
    h.on(load);
    h.play = function (volume) {
      var a = cache.cloneNode();
      a.volume = volume == null ? (opts.volume == null ? 1 : opts.volume) : volume;
      var p = a.play();
      if (p && p.catch) p.catch(function () {});
      return a;
    };
    return h;
  }

  function video(id, src, opts) {
    var h = knob(id, src, Object.assign({}, opts, { type: 'video' }));
    var el = document.createElement('video');
    el.src = h.v;
    el.muted = true;
    el.loop = true;
    el.playsInline = true;
    h.el = el;
    h.on(function (v) { var t = el.currentTime; el.src = v; el.currentTime = t; el.play().catch(function () {}); });
    return h;
  }

  // Group shorthand: ba.knobs('player', { jump: [12, 4, 30], color: '#ffcc00', wings: false })
  function group(prefix, defs) {
    var out = {};
    Object.keys(defs).forEach(function (name) {
      var d = defs[name];
      var id = prefix ? prefix + '.' + name : name;
      if (Array.isArray(d)) out[name] = knob(id, d[0], { min: d[1], max: d[2], step: d[3] });
      else if (d && typeof d === 'object' && 'default' in d) out[name] = knob(id, d.default, d);
      else out[name] = knob(id, d);
    });
    return out;
  }

  function setOverrides(next) {
    var changed = Object.keys(Object.assign({}, overrides, next || {}));
    overrides = Object.assign({}, next || {});
    refresh(changed);
  }

  function setTuning(next) {
    var changed = Object.keys(Object.assign({}, tuning, next || {}));
    tuning = Object.assign({}, next || {});
    refresh(changed);
  }

  function track(name, n) {
    if (inFrame) window.parent.postMessage({ ba: 'track', name: String(name), n: n == null ? 1 : n }, '*');
  }

  window.addEventListener('message', function (e) {
    var m = e.data;
    if (!m || typeof m !== 'object' || !m.ba) return;
    if (m.ba === 'overrides') setOverrides(m.overrides);
    else if (m.ba === 'tuning') setTuning(m.tuning);
    else if (m.ba === 'ping') report();
  });

  // Live sync with the dev server when the game runs on its own (not inside the Studio).
  if (api && !inFrame && window.EventSource) {
    var es = new EventSource(api + '/events');
    es.addEventListener('tuning', function (e) { setTuning(JSON.parse(e.data)); });
    es.addEventListener('reload', function () { location.reload(); });
  }

  window.ba = {
    __runtime: true,
    knob: knob,
    knobs: group,
    image: image,
    sound: sound,
    video: video,
    track: track,
    get: function (id) { return knobs[id] ? knobs[id].value : resolve(id); },
    on: function (id, fn) { if (knobs[id]) knobs[id].listeners.push(fn); },
    onAny: function (fn) { anyListeners.push(fn); },
    values: values,
    registry: registry,
    variant: boot.variant || null,
  };

  if (inFrame) {
    // Digits 1-9 switch variants in the Studio even while the game has focus.
    window.addEventListener('keydown', function (e) {
      if (/^Digit[1-9]$/.test(e.code) && !e.repeat && !(e.target && e.target.closest && e.target.closest('input, textarea'))) {
        window.parent.postMessage({ ba: 'key', digit: Number(e.code.slice(5)) }, '*');
      }
    });
    window.parent.postMessage({ ba: 'hello' }, '*');
  }
})();
