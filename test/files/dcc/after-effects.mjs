// A stand-in for After Effects, for test/dcc.test.mjs. Every object has the members of the guides engines/after-effects was written from
// (ae-scripting.docsforadobe.dev, extendscript.docsforadobe.dev) that the panel uses, and nothing else: reading or setting anything that isn't
// documented throws. JavaScript newer than 1999 is taken away too. It shows that the calls are the documented ones, not that After
// Effects does what is expected of them.
import vm from 'node:vm';
import zlib from 'node:zlib';
import { readFileSync, writeFileSync, existsSync, mkdirSync, readdirSync, statSync, rmSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';

const strict = (o, name) => new Proxy(o, {
  get(t, k) { if (typeof k !== 'symbol' && !(k in t)) throw new Error(`${name}.${k} is not in the guide`); const v = Reflect.get(t, k); return v; },
  set(t, k, v) { if (!(k in t)) throw new Error(`${name}.${k} can't be set: it is not in the guide`); return Reflect.set(t, k, v); },
});
// Node 20 has no crc32
const crc = zlib.crc32 || ((b) => { let c = ~0; for (const x of b) { c ^= x; for (let i = 0; i < 8; i++) c = (c >>> 1) ^ (c & 1 ? 0xedb88320 : 0); } return ~c >>> 0; });
function png(w, h, t) { // a ball at t, 0 to 1
  const cx = Math.round(w * (0.1 + 0.8 * t)), cy = Math.round(h * (0.75 - 1.8 * t * (1 - t))), r = Math.floor(h / 9), rows = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++) for (let x = 0, i = y * (w * 3 + 1) + 1; x < w; x++, i += 3) { const c = (x - cx) ** 2 + (y - cy) ** 2 < r * r ? [240, 160, 60] : y > h * 0.86 ? [92, 84, 70] : [58, 74, 104]; rows[i] = c[0]; rows[i + 1] = c[1]; rows[i + 2] = c[2]; }
  const chunk = (k, d) => { const body = Buffer.concat([Buffer.from(k), d]), out = Buffer.alloc(8); out.writeUInt32BE(d.length); out.writeUInt32BE(crc(body), 4); return Buffer.concat([out.subarray(0, 4), body, out.subarray(4)]); };
  const head = Buffer.alloc(13); head.writeUInt32BE(w); head.writeUInt32BE(h, 4); head.set([8, 2, 0, 0, 0], 8);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', zlib.deflateSync(rows, { level: 1 })), chunk('IEND', Buffer.alloc(0))]);
}

const ES3 = { Array: 'concat join pop push reverse shift slice sort splice toString toLocaleString unshift', String: 'charAt charCodeAt concat indexOf lastIndexOf localeCompare match replace search slice split substr substring toLowerCase toUpperCase toString valueOf',
  Object: 'hasOwnProperty isPrototypeOf propertyIsEnumerable toString toLocaleString valueOf', Function: 'apply call toString' };

export function afterEffects({ script, folder, project, templates = ['PNG'], formats = { PNG: 'PNG Sequence' }, noWriting = false }) {
  const log = [], controls = {}, settings = {}, ctx = vm.createContext({}), array = vm.runInContext('(function () { return [].slice.call(arguments); })', ctx);
  const world = { log, controls, settings, answer: {}, alerts: [], opened: [], renderStops: false, get said() { return controls.statictext.at(-1).text; } };

  class File {
    constructor(path) { this.fsName = String(path); this.encoding = ''; this.lineFeed = ''; this._mode = ''; return strict(this, 'File'); }
    get name() { return encodeURI(basename(this.fsName)); }
    get parent() { return new Folder(dirname(this.fsName)); }
    get exists() { return existsSync(this.fsName) && !statSync(this.fsName).isDirectory(); }
    get length() { return statSync(this.fsName).size; }
    _enc() { return this.encoding === 'BINARY' ? 'latin1' : 'utf8'; }
    open(mode) { if (mode === 'w' ? noWriting || !existsSync(dirname(this.fsName)) : !this.exists) return false; this._mode = mode; if (mode === 'w') writeFileSync(this.fsName, ''); this._parts = []; return true; }
    read() { if (this._mode !== 'r') throw new Error('not open'); return readFileSync(this.fsName, this._enc()); }
    write(s) { if (this._mode !== 'w') return false; this._parts.push(s); return true; }
    close() { if (this._mode === 'w') writeFileSync(this.fsName, this._parts.join(''), this._enc()); this._mode = ''; return true; }
    remove() { rmSync(this.fsName); return true; }
    execute() { world.opened.push(basename(this.fsName)); return true; }
    static openDialog(_prompt, _filter, many) { return world.answer.files ? array(...world.answer.files.map((f) => new File(f))).slice(0, many ? undefined : 1) : null; }
  }
  Object.assign(File.prototype, { _parts: null });
  class Folder {
    constructor(path) { this.fsName = String(path); return strict(this, 'Folder'); }
    get name() { return encodeURI(basename(this.fsName)); }
    get parent() { return new Folder(dirname(this.fsName)); }
    get exists() { return existsSync(this.fsName) && statSync(this.fsName).isDirectory(); }
    create() { if (noWriting) return false; mkdirSync(this.fsName); return true; }
    getFiles(mask) { return array(...readdirSync(this.fsName).reverse().map((f) => new File(join(this.fsName, f))).filter((f) => !mask || mask(f))); }
    remove() { rmSync(this.fsName, { recursive: true }); return true; }
    execute() { world.opened.push(basename(this.fsName)); return true; }
  }

  // ---------- the project ----------
  const RQItemStatus = strict({ QUEUED: 3015, UNQUEUED: 3014, DONE: 3019, USER_STOPPED: 3017 }, 'RQItemStatus'), items = [], queue = [];
  let ids = 1;
  class MarkerValue { constructor(comment) { this.comment = comment; this.duration = 0; this.label = 0; return strict(this, 'MarkerValue'); } }
  class Shape { constructor() { this.vertices = []; this.inTangents = []; this.outTangents = []; this.closed = false; return strict(this, 'Shape'); } }
  const markerProperty = () => {
    const keys = [], sort = () => keys.sort((a, b) => a[0] - b[0]);
    return strict({ get numKeys() { return keys.length; }, keyTime: (i) => keys[i - 1][0], keyValue: (i) => keys[i - 1][1], removeKey(i) { keys.splice(i - 1, 1); },
      nearestKeyIndex: (t) => keys.reduce((best, k, i) => (Math.abs(k[0] - t) < Math.abs(keys[best][0] - t) ? i : best), 0) + 1,
      setValueAtTime(t, v) { const at = keys.findIndex((k) => Math.abs(k[0] - t) < 1e-6); if (at >= 0) keys.splice(at, 1); keys.push([t, v]); sort(); } }, 'markerProperty');
  };
  const group = (name) => { // a property made before another one was added can't be used any more, as in After Effects
    const kids = []; let age = 0;
    const g = strict({ name, property(k) { const p = typeof k === 'number' ? kids[k - 1] : kids.find((x) => x.name === k) || (/^ADBE (Transform|Vectors|Root Vectors) Group$/.test(k) ? add(group(k)) : /^ADBE (Position|Scale|Vector Shape|Vector Stroke Color|Vector Stroke Width)$/.test(k) ? add(leaf(k)) : null); if (!p) throw new Error(`no property ${k}`); return p; },
      addProperty(k) { if (!/^ADBE Vector (Group|Shape - Group|Graphic - Stroke)$/.test(k)) throw new Error(`can't add ${k}`); age++; return add(group(k), true); }, kids }, 'PropertyGroup');
    const add = (p, checked) => { kids.push(p); if (!checked) return p; const born = age; return new Proxy(p, { get(t, k) { if (born !== age) throw new Error('Object is invalid'); return t[k]; } }); };
    return g;
  };
  const leaf = (name) => strict({ name, value: null, setValue(v) { this.value = v; } }, name);
  const layerOf = (comp, source) => { const root = group('layer'), l = strict({ name: source ? source.name : 'Shape Layer', comment: '', guideLayer: false, label: 0, inPoint: 0, outPoint: comp.duration, startTime: 0, locked: false, source, property: root.property, remove() { comp._layers.splice(comp._layers.indexOf(l), 1); } }, 'Layer'); return l; };
  class CompItem {
    constructor(name, width, height, pixelAspect, duration, frameRate) {
      if (!(width >= 4 && height >= 4 && Number.isInteger(width) && Number.isInteger(height) && frameRate >= 1 && frameRate <= 99)) throw new Error(`addComp: ${width} x ${height} at ${frameRate}`);
      Object.assign(this, { name, width, height, pixelAspect, duration, frameRate, id: ids++, time: 0, workAreaStart: 0, workAreaDuration: duration, _layers: [], markerProperty: markerProperty() });
      const self = this;
      this.layers = strict({ get length() { return self._layers.length; }, add(item) { const l = layerOf(self, item); self._layers.unshift(l); return l; }, addShape() { const l = layerOf(self, null); self._layers.unshift(l); return l; } }, 'LayerCollection');
      return strict(this, 'CompItem');
    }
    get frameDuration() { return 1 / this.frameRate; }
    layer(i) { return this._layers[i - 1]; }
    openInViewer() { log.push(`viewer ${this.name}`); }
    remove() { items.splice(items.findIndex((x) => x.id === this.id), 1); for (let i = queue.length; i--;) if (queue[i]._comp.id === this.id) queue.splice(i, 1); }
  }
  const outputModule = () => strict({ templates: array(...templates), file: null, _format: 'QuickTime', applyTemplate(n) { if (formats[n] === undefined) throw new Error('this template needs a codec that is missing'); this._format = formats[n]; }, getSettings(f) { if (f !== 3) throw new Error('format'); return { Format: this._format }; } }, 'OutputModule');
  const queued = (comp) => { const om = outputModule(), it = strict({ _comp: comp, _on: true, _done: 0, timeSpanStart: 0, timeSpanDuration: comp.duration, get render() { return this._on; }, set render(v) { this._on = v; }, get status() { return this._done || (this._on ? RQItemStatus.QUEUED : RQItemStatus.UNQUEUED); }, outputModule: () => om, remove() { queue.splice(queue.indexOf(it), 1); } }, 'RenderQueueItem'); queue.push(it); return it; };
  const renderQueue = strict({ get numItems() { return queue.length; }, item: (i) => queue[i - 1], items: strict({ add: queued }, 'RQItemCollection'),
    render() {
      for (const it of queue.filter((x) => x.status === RQItemStatus.QUEUED)) {
        const c = it._comp, om = it.outputModule(1), n = Math.round(it.timeSpanDuration * c.frameRate), l = c._layers[0], of = l.source, ext = om.file.fsName.split('.').pop();
        log.push(`render ${of.name}: ${n} of ${c.width}x${c.height} at ${+c.frameRate.toFixed(3)} from ${+(-l.startTime).toFixed(4)}, ${om._format}`);
        for (let i = 0; i < n; i++) { if (world.renderStops && i === 2) { it._done = RQItemStatus.USER_STOPPED; return; } writeFileSync(om.file.fsName.replace('[#####]', String(i).padStart(5, '0')), png(c.width, c.height, (i / c.frameRate - l.startTime) / of.duration)); }
        if (!/png|jpe?g/i.test(om._format) || (/png/i.test(om._format) ? ext !== 'png' : ext !== 'jpg')) throw new Error(`a ${ext} from ${om._format}`);
        it._done = RQItemStatus.DONE;
      }
    } }, 'RenderQueue');
  const app = strict({ project: strict({ file: project ? new File(project) : null, activeItem: null, renderQueue, get numItems() { return items.length; }, item: (i) => items[i - 1], itemByID: (id) => items.find((x) => x.id === id) || null,
    items: strict({ addComp(...a) { const c = new CompItem(...a); items.push(c); return c; } }, 'ItemCollection') }, 'Project'),
  settings: strict({ haveSetting: (s, k) => `${s}/${k}` in settings, getSetting: (s, k) => settings[`${s}/${k}`], saveSetting(s, k, v) { settings[`${s}/${k}`] = String(v); } }, 'Settings'),
  beginUndoGroup: (n) => { log.push(`undo ${n}`); }, endUndoGroup: () => { log.push('undo end'); } }, 'Application');

  // ---------- ScriptUI ----------
  const listItems = () => { const list = []; let sel = null;
    return { add(kind, text) { if (kind !== 'item' || text === '-' || !text) throw new Error(`list item "${text}"`); const it = strict({ text, subItems: [{ text: '' }, { text: '' }], get index() { return list.indexOf(it); } }, 'ListItem'); list.push(it); return it; }, removeAll() { list.length = 0; sel = null; },
      get selection() { return sel; }, set selection(v) { sel = typeof v === 'number' ? list[v] : v; if (this.onChange) this.onChange(); }, items: list }; };
  const KINDS = { group: { orientation: '', alignment: null, alignChildren: null }, button: { helpTip: '', onClick: null, text: '' }, statictext: { text: '', preferredSize: null }, edittext: { text: '', characters: 0, preferredSize: null, enabled: true, onChange: null },
    checkbox: { text: '', value: false, enabled: true, onClick: null }, dropdownlist: { preferredSize: {}, onChange: null, helpTip: '' }, listbox: { preferredSize: null, helpTip: '', alignment: null, onChange: null, onDoubleClick: null } };
  const container = { add(kind, _bounds, words) {
    if (!KINDS[kind]) throw new Error(`no control ${kind}`);
    const own = Object.defineProperties({ ...KINDS[kind] }, Object.getOwnPropertyDescriptors(/list/.test(kind) ? listItems() : kind === 'group' ? container : {}));
    if ('text' in own) own.text = words;
    const c = strict(own, kind); if (kind === 'button' || kind === 'checkbox') controls[words] = c; else (controls[kind] = controls[kind] || []).push(c);
    return c;
  } };
  const top = () => ({ ...container, orientation: '', alignChildren: null, spacing: 0, margins: 0, onResizing: null, onResize: null, layout: { resize() {}, layout() {} } });
  class Window { constructor() { return strict(Object.assign(this, top(), { center() {}, show() { log.push('window'); }, update() {} }), 'Window'); } }
  class Panel { constructor() { return strict(Object.assign(this, top(), { inside: null }), 'Panel'); } }

  Object.assign(ctx, { app, File, Folder, CompItem, MarkerValue, Shape, RQItemStatus, Window, Panel, GetSettingsFormat: strict({ STRING: 3 }, 'GetSettingsFormat'), $: strict({ fileName: script, os: 'Windows/64' }, '$'),
    alert: (m) => { world.alerts.push(m); }, prompt: () => world.answer.prompt, timeToCurrentFormat: (t, fps) => `f${Math.round(t * fps)}` });
  vm.runInContext(`(function (keep) { var k, i, list, C; for (k in keep) { C = this[k]; list = Object.getOwnPropertyNames(C.prototype); for (i = 0; i < list.length; i++) if (list[i] !== 'constructor' && list[i] !== 'length' && list[i] !== 'name' && list[i] !== 'arguments' && list[i] !== 'caller' && (' ' + keep[k] + ' ').indexOf(' ' + list[i] + ' ') < 0) delete C.prototype[list[i]]; }
    var names = Object.getOwnPropertyNames(Object); for (i = 0; i < names.length; i++) if (names[i] !== 'prototype') try { delete Object[names[i]]; } catch (e) {} delete Array.isArray; delete Array.from; delete Date.now; delete this.JSON; delete this.Promise; delete this.Map; delete this.Set; })(${JSON.stringify(ES3)})`, ctx);
  return Object.assign(world, { app, items, queue, comp: (...a) => { const c = new CompItem(...a); items.push(c); return c; }, queued, MarkerValue, strict,
    start(docked) { ctx.host = docked ? new Panel() : {}; vm.runInContext(`(function () {${readFileSync(script, 'utf8')}\n}).call(host)`.replace('  build();\n})(this);', '  build();\n  host.inside = { parseJson: parseJson, notesOf: notesOf, oneRound: oneRound, answerOf: answerOf, feedbackOf: feedbackOf, pageSpec: pageSpec, state: function (v) { state = v; } };\n})(host);'), ctx, { filename: basename(script) }); return ctx.host.inside; },
    press(name) { if (!controls[name]) throw new Error(`no button ${name}`); world.alerts.length = 0; controls[name].onClick(); return world.alerts.join('\n'); } });
}
