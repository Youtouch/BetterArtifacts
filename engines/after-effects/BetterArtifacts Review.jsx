// BetterArtifacts Review: a panel for After Effects. Frames of your composition go on a review page (one web page), and the notes that come
// back become markers and guide layers. Nothing is uploaded. Install and use: docs/connect/after-effects.md. Apache License 2.0.
//
// ExtendScript is JavaScript from 1999: no JSON, no let, no Array.indexOf. It also reads "a || b && c" and "a ? b : c ? d : e" from left to
// right, so those are written with brackets. Calls are from https://ae-scripting.docsforadobe.dev and https://extendscript.docsforadobe.dev .
// Frames go through the render queue: CompItem.saveFrameToPng isn't in the guide, returns before its file is there, and gives other colors in
// projects with color management.
(function (host) {
  var EMPTY = 'BetterArtifacts Review.html', SECTION = 'BetterArtifacts Review', TAG = 'betterartifacts review';
  var MOST = 300, PICTURE = 1920, CLIP = 960; // pictures in one clip, and widths in pixels: a page carries its pictures inside
  var WORDS = { dislike: 'Problem', change: 'Change', like: 'Keep', idea: 'Idea', note: 'Note' }, SPOKEN = 'Spoken note: listen to it on the page';
  var RGB = { dislike: [1, 0.231, 0.188], change: [1, 0.69, 0.125], like: [0.204, 0.78, 0.349], idea: [0.176, 0.612, 1], note: [0.557, 0.557, 0.576] };
  var LABEL = { dislike: 1, change: 2, like: 9, idea: 8, note: 0 }; // After Effects' own first set: 1 red, 2 yellow, 8 blue, 9 green
  var FILL_CSS = '.rk-panels{padding:0;gap:0}.rk-p{border-radius:0}.rk-p-body{padding:0}.rk-spr{position:absolute;inset:-4px;height:auto;min-height:0}.rk-spr-strip,.rk-spr .rk-seq-info{display:none}.rk-spr canvas{image-rendering:auto}';
  var here = new File($.fileName).parent, ui = {}, state = null, statePath = '', notes = [], rows = [], filling = false;

  // ---------- JSON, words, files ----------

  function quote(s) {
    var out = '"', i, c, h;
    s = String(s);
    for (i = 0; i < s.length; i++) {
      c = s.charCodeAt(i);
      if (c === 34 || c === 92) out += '\\' + s.charAt(i);
      else if (c < 32 || c === 60 || c > 126) { h = c.toString(16); while (h.length < 4) h = '0' + h; out += '\\u' + h; }
      else out += s.charAt(i);
    }
    return out + '"';
  }
  function isArray(v) { return v instanceof Array; }
  function isObject(v) { return typeof v === 'object' && v !== null && !isArray(v); }
  function isNumber(v) { return typeof v === 'number' && isFinite(v); }
  function own(o, k) { return Object.prototype.hasOwnProperty.call(o, k); }
  function toJson(v) {
    var out = [], i, k;
    if (v === null || v === undefined) return 'null';
    if (typeof v === 'string') return quote(v);
    if (typeof v === 'number') return isFinite(v) ? String(v) : 'null';
    if (typeof v === 'boolean') return String(v);
    if (isArray(v)) { for (i = 0; i < v.length; i++) out.push(toJson(v[i])); return '[' + out.join(',') + ']'; }
    for (k in v) if (own(v, k) && v[k] !== undefined) out.push(quote(k) + ':' + toJson(v[k]));
    return '{' + out.join(',') + '}';
  }
  // Reads JSON and nothing else: a feedback file comes from someone else, so it is never run as code.
  function parseJson(s) {
    var i = 0, ESC = { '"': '"', '\\': '\\', '/': '/', b: '\b', f: '\f', n: '\n', r: '\r', t: '\t' }, NUMBER = /^-?(0|[1-9]\d*)(\.\d+)?([eE][+-]?\d+)?/;
    function bad() { throw new Error('not JSON'); }
    function space() { var c; for (;;) { c = s.charCodeAt(i); if (c === 32 || c === 10 || c === 13 || c === 9) i++; else return; } }
    function text() {
      var out = '', start = ++i, c, hex;
      for (;;) {
        if (i >= s.length) bad();
        c = s.charAt(i);
        if (c === '"') { out += s.substring(start, i); i++; return out; }
        if (c === '\\') {
          out += s.substring(start, i); c = s.charAt(i + 1);
          if (c === 'u') { hex = s.substr(i + 2, 4); if (!/^[0-9a-fA-F]{4}$/.test(hex)) bad(); out += String.fromCharCode(parseInt(hex, 16)); i += 6; }
          else { if (!own(ESC, c)) bad(); out += ESC[c]; i += 2; }
          start = i;
        } else i++;
      }
    }
    function value(deep) {
      var c, out, k, m;
      if (deep > 100) bad();
      space(); c = s.charAt(i);
      if (c === '"') return text();
      if (c === '{') {
        out = {}; i++; space();
        if (s.charAt(i) === '}') { i++; return out; }
        for (;;) {
          space(); if (s.charAt(i) !== '"') bad();
          k = text(); space(); if (s.charAt(i++) !== ':') bad();
          m = value(deep + 1); if (k !== '__proto__') out[k] = m;
          space(); c = s.charAt(i++);
          if (c === '}') return out;
          if (c !== ',') bad();
        }
      }
      if (c === '[') {
        out = []; i++; space();
        if (s.charAt(i) === ']') { i++; return out; }
        for (;;) { out.push(value(deep + 1)); space(); c = s.charAt(i++); if (c === ']') return out; if (c !== ',') bad(); }
      }
      if (s.substr(i, 4) === 'true') { i += 4; return true; }
      if (s.substr(i, 5) === 'false') { i += 5; return false; }
      if (s.substr(i, 4) === 'null') { i += 4; return null; }
      m = NUMBER.exec(s.substr(i, 40)); if (!m) bad();
      i += m[0].length; return Number(m[0]);
    }
    if (s.charCodeAt(0) === 0xfeff) i = 1;
    var out = value(0);
    space(); if (i < s.length) bad();
    return out;
  }
  function oneLine(v) { return v === null || v === undefined ? '' : String(v).replace(/[\s\u00a0]+/g, ' ').replace(/^ | $/g, ''); }
  function slug(s) { return String(s).toLowerCase().replace(/[\x00-\x2c\x2e\x2f\x3a-\x40\x5b-\x5e\x60\x7b-\xbf]+/g, '-').replace(/^-+/, '').replace(/-+$/, '') || 'review'; }
  function pad(n, k) { var s = String(n); while (s.length < k) s = '0' + s; return s; }
  function cut(s, n) { return s.length > n ? s.substring(0, n - 1).replace(/[\ud800-\udbff]$/, '') + '\u2026' : s; }
  function find(list, v) { for (var i = 0; i < list.length; i++) if (list[i] === v) return i; return -1; }
  function problem(words) { var e = new Error(words); e.known = true; return e; }

  function read(file, encoding) {
    file.encoding = encoding;
    if (!file.open('r')) throw problem('Can\'t open ' + file.fsName);
    var s = file.read();
    file.close();
    return s;
  }
  var ALLOW = 'If scripts may not write files yet: Preferences (on a Mac, Settings) > Scripting & Expressions, and tick "Allow Scripts To Write Files And Access Network".';
  function openToWrite(file) {
    file.encoding = 'UTF8'; file.lineFeed = 'Unix';
    if (!file.open('w')) throw problem('Can\'t write ' + file.fsName + '.\n' + ALLOW);
    return file;
  }
  function save(file, text) {
    openToWrite(file);
    var ok = file.write(text);
    file.close();
    if (!ok) throw problem('Can\'t write ' + file.fsName + '. Is the disk full?');
  }
  function folderAt(path) {
    var f = new Folder(path);
    if (!f.exists) { if (!f.parent.exists) folderAt(f.parent.fsName); if (!f.create()) throw problem('The folder ' + path + ' can\'t be made.\n' + ALLOW); }
    return f;
  }

  // ---------- what is kept, beside the project ----------

  function open() {
    var file = app.project ? app.project.file : null, name, path, f, kept = null;
    if (!file) throw problem('Save the project first: its pictures and pages go in a review folder beside it.');
    name = decodeURI(file.name).replace(/\.[^.]*$/, '').replace(/[\s._-]*v\d+$/i, '') || 'review'; // shot_v003 is shot: its versions share their list
    path = file.parent.fsName + '/review/' + slug(name) + '.desk.json';
    if (path === statePath) return false;
    f = new File(path);
    if (f.exists) {
      try { kept = parseJson(read(f, 'UTF8')); } catch (e) { throw problem(path + ' can\'t be read. Rename or remove it to start a new list.'); }
    }
    state = isObject(kept) ? kept : {};
    var first = { title: name.replace(/_/g, ' '), question: '', round: 1, kind: 'pictures', pictures: [], clips: [], pages: [], docs: [], show: '*', answers: {}, markers: [] }, k;
    for (k in first) if (own(first, k) && !own(state, k)) state[k] = first[k];
    statePath = path;
    notes = readNotes();
    return true;
  }
  function home() { return new File(statePath).parent.fsName; }
  function keep() { folderAt(home()); save(new File(statePath), toJson(state)); }

  function currentComp() {
    var c = app.project.activeItem;
    if (!c || !(c instanceof CompItem)) throw problem('Open a composition and click in its timeline first.');
    return c;
  }
  function compOf(version) { // the composition a version was taken from, or the one that is open
    var c = null;
    if (version) { try { c = app.project.itemByID(version.comp); } catch (e) { c = null; } }
    return c && c instanceof CompItem ? c : currentComp();
  }

  // ---------- frames ----------

  // The output module's templates have the names of their language and whatever the artist called them, so what counts is the format one writes.
  function pickTemplate(item) {
    var names = item.outputModule(1).templates, saved = app.settings.haveSetting(SECTION, 'template') ? app.settings.getSetting(SECTION, 'template') : '', jpg = null, i, kind;
    function writes(name) {
      try {
        item.outputModule(1).applyTemplate(name);
        var format = String(item.outputModule(1).getSettings(GetSettingsFormat.STRING).Format);
        return /png/i.test(format) ? 'png' : (/jpe?g/i.test(format) ? 'jpg' : '');
      } catch (e) { return ''; } // a template for a codec that isn't installed
    }
    if (saved && find(names, saved) >= 0) { kind = writes(saved); if (kind) return kind; }
    for (i = 0; i < names.length; i++) {
      if (/^_HIDDEN/.test(names[i])) continue;
      kind = writes(names[i]);
      if (kind === 'png') { app.settings.saveSetting(SECTION, 'template', names[i]); return kind; }
      if (kind && jpg === null) jpg = names[i];
    }
    if (jpg !== null) { app.settings.saveSetting(SECTION, 'template', jpg); return writes(jpg); }
    throw problem('After Effects needs one setting to write pictures, once:\n\n1. Edit > Templates > Output Module.\n2. New. Format: PNG Sequence (or JPEG Sequence, for smaller pages). OK.\n3. Give it a name, OK, and press this button again.');
  }

  function numberOf(f) { var m = /(\d+)\.\w+$/.exec(f.name); return m ? Number(m[1]) : 0; }

  // Renders frames through a composition of our own with yours inside, at the page's size and rate. Yours isn't changed, and what was waiting in
  // the render queue waits again after.
  function shoot(comp, start, count, step, width, folder) {
    var rate = comp.frameRate / step, wide = comp.width * comp.pixelAspect, k = Math.min(1, width / wide), w = Math.max(4, Math.round(wide * k)), h = Math.max(4, Math.round(comp.height * k));
    var queue = app.project.renderQueue, waiting = [], temp = null, item = null, layer, done = false, made, i, out = [];
    if (rate < 1) throw problem('That is too long for one page. Shorten the work area.');
    try {
      for (i = 1; i <= queue.numItems; i++) if (queue.item(i).status === RQItemStatus.QUEUED) { waiting.push(queue.item(i)); }
      for (i = 0; i < waiting.length; i++) waiting[i].render = false;
      temp = app.project.items.addComp('Review frames', w, h, 1, count / rate, rate);
      layer = temp.layers.add(comp);
      layer.startTime = -start;
      layer.property('ADBE Transform Group').property('ADBE Scale').setValue([100 * w / wide, 100 * h / comp.height]);
      item = queue.items.add(temp);
      item.timeSpanStart = 0;
      item.timeSpanDuration = temp.duration;
      var ext = pickTemplate(item);
      item.outputModule(1).file = new File(folder.fsName + '/f_[#####].' + ext);
      queue.render();
      done = item.status === RQItemStatus.DONE;
    } finally {
      try { if (item) item.remove(); } catch (e1) { /* it went with its composition */ }
      try { if (temp) temp.remove(); } catch (e2) { /* never made */ }
      for (i = 0; i < waiting.length; i++) waiting[i].render = true;
    }
    made = folder.getFiles(function (f) { return f instanceof File && /\.(png|jpe?g)$/i.test(f.name); }) || [];
    made.sort(function (a, b) { return numberOf(a) - numberOf(b); });
    if (!done || made.length !== count) throw problem(made.length || done ? 'After Effects made ' + made.length + ' of ' + count + ' pictures. Nothing was added.' : 'The render was stopped. Nothing was added.');
    for (i = 0; i < made.length; i++) out.push(decodeURI(made[i].name));
    return { files: out, size: [w, h] };
  }
  function clear(folder) { // only a folder shoot() wrote in
    var list = folder.getFiles() || [], i;
    for (i = 0; i < list.length; i++) list[i].remove();
    folder.remove();
  }

  function add(kind) {
    var comp = currentComp(), rate = comp.frameRate, start, count = 1, step = 1, folder, shot, n = 2, base, version, i, t, keys, words, list = state[kind], used = {}, d = new Date();
    if (kind === 'clips') {
      start = comp.workAreaStart;
      count = Math.max(1, Math.round(comp.workAreaDuration * rate));
      step = Math.ceil(count / MOST); // a longer one gives every 2nd, 3rd... frame
      count = Math.ceil(count / step);
    } else start = comp.time;
    base = home() + '/versions/' + slug(state.title).substring(0, 40) + '-' + d.getFullYear() + pad(d.getMonth() + 1, 2) + pad(d.getDate(), 2) + '-' + pad(d.getHours(), 2) + pad(d.getMinutes(), 2) + pad(d.getSeconds(), 2);
    folder = new Folder(base);
    while (folder.exists) folder = new Folder(base + '-' + n++);
    folder = folderAt(folder.fsName);
    try { shot = shoot(comp, start, count, step, kind === 'clips' ? CLIP : PICTURE, folder); }
    catch (e) { clear(folder); throw e; }
    version = { name: 'Today', folder: decodeURI(folder.name), files: shot.files, size: shot.size, comp: comp.id, start: start, rate: rate, step: step, moments: [] };
    version.detail = comp.name + ', ' + (kind === 'clips' ? count + ' frames' + (step > 1 ? ' (one of every ' + step + ')' : '') + ', ' + (count * step / rate).toFixed(1) + ' s' : 'at ' + timeToCurrentFormat(start, rate));
    if (kind === 'clips') {
      keys = comp.markerProperty;
      for (i = 1; i <= keys.numKeys; i++) {
        t = keys.keyTime(i); words = oneLine(keys.keyValue(i).comment);
        if (words && t >= start - 0.0001 && t < start + count * step / rate - 0.0001 && find(state.markers, keys.keyValue(i).comment) < 0) version.moments.push([t - start, words]);
      }
    }
    for (i = 0; i < list.length; i++) used[list[i].name] = 1;
    if (list.length) { n = list.length + 1; while (own(used, 'Version ' + n)) n++; version.name = 'Version ' + n; }
    list.push(version);
    state.kind = kind;
    keep();
    return 'Added "' + version.name + '": ' + version.detail + '.';
  }

  // ---------- the page: the same as connect/apps/review_page.py makes ----------

  function optionId(i) { return i ? String.fromCharCode(97 + (i - 1) % 26) + (i > 26 ? Math.floor((i - 1) / 26) + 1 : '') : 'today'; }
  function up(x, digits) { var k = Math.pow(10, digits); return Math.ceil(Math.round(x * k * 1000000) / 1000000) / k; } // a moment rounded down lands on the frame before
  function extOf(name) { return name.substring(name.lastIndexOf('.')).toLowerCase(); }

  function pageSpec(versions, clips) {
    var options = [], frames = {}, files = [], size = [0, 0], loop = 0, i, j, v, id, o, names, fps, name, title = state.title || 'Review';
    for (i = 0; i < versions.length; i++) {
      v = versions[i]; id = optionId(i);
      if (v.size[0] * v.size[1] > size[0] * size[1]) size = v.size;
      o = { id: id, label: v.name, summary: v.detail };
      if (clips) {
        names = [];
        for (j = 0; j < v.files.length; j++) { name = id + '/' + pad(j, 4) + extOf(v.files[j]); names.push(name); files.push([name, v.folder + '/' + v.files[j]]); }
        frames[id] = names; fps = v.rate / v.step; fps = fps % 1 ? up(fps, 3) : fps;
        loop = Math.max(loop, names.length / fps);
        o.tokens = { 'shot-sheet': id, 'shot-fps': fps };
        if (v.moments.length) { o.moments = []; for (j = 0; j < v.moments.length; j++) o.moments.push({ t: up(v.moments[j][0], 4), label: v.moments[j][1] }); }
      } else {
        name = id + extOf(v.files[0]); files.push([name, v.folder + '/' + v.files[0]]);
        o.media = { type: 'image', src: name };
      }
      options.push(o);
    }
    var spec = { format: 'betterartifacts.review/1.3', maker: {}, review: slug(title), round: state.round, title: title,
      question: state.question || (versions.length > 1 ? 'Which one, and why?' : 'What should change?'), view: versions.length > 1 ? 'grid' : 'single', stage: { width: size[0], height: size[1] } };
    if (clips) { spec.loop = up(loop, 4); spec.tokens = { shot: 'sprite @Shot' }; spec.data = { frames: frames }; spec.panels = [{ sprite: 'shot', part: 'picture' }]; }
    else spec.panels = [{ image: files[0][0], part: 'picture' }];
    spec.options = options;
    return { spec: spec, files: files };
  }

  var ABC = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  function writeBase64(out, s) {
    var part = '', i, a, b, c, n = s.length;
    for (i = 0; i < n; i += 3) {
      a = s.charCodeAt(i) & 255; b = i + 1 < n ? s.charCodeAt(i + 1) & 255 : 0; c = i + 2 < n ? s.charCodeAt(i + 2) & 255 : 0;
      part += ABC.charAt(a >> 2) + ABC.charAt(((a & 3) << 4) | (b >> 4)) + (i + 1 < n ? ABC.charAt(((b & 15) << 2) | (c >> 6)) : '=') + (i + 2 < n ? ABC.charAt(c & 63) : '=');
      if (part.length > 8000) { out.write(part); part = ''; } // short pieces: ExtendScript slows down on long texts
    }
    out.write(part);
  }

  function makePage() {
    var versions = state[state.kind], clips = state.kind === 'clips', made, empty, out, i, j, f, a, b, c, kept = [];
    if (!versions.length) throw problem('There is nothing to send yet. Add a frame or the work area first.');
    for (i = 0; i < versions.length; i++) for (j = 0; j < versions[i].files.length; j++) {
      f = new File(home() + '/versions/' + versions[i].folder + '/' + versions[i].files[j]);
      if (!f.exists) throw problem('Pictures of "' + versions[i].name + '" are gone (' + f.fsName + '). Take it off the list and add it again.');
    }
    f = new File(here.fsName + '/' + EMPTY);
    if (!f.exists) throw problem('"' + EMPTY + '" has to be beside this script. Copy both files of the download.');
    empty = read(f, 'UTF8');
    a = empty.indexOf('RK-TITLE'); b = empty.indexOf('/*RK-CONFIG*/'); c = empty.indexOf('/*RK-FILES*/');
    i = empty.indexOf('</head>');
    if (a < 0 || i < a || b < i || c < b) throw problem('"' + EMPTY + '" is not the empty review page that came with this script.');
    made = pageSpec(versions, clips);
    out = openToWrite(new File(home() + '/' + made.spec.review + '-r' + state.round + '.html'));
    try {
      out.write(empty.substring(0, a) + made.spec.title.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;') + empty.substring(a + 8, i) + '<style>\n' + FILL_CSS + '\n</style>\n');
      out.write(empty.substring(i, b) + toJson(made.spec) + empty.substring(b + 13, c) + '{');
      for (i = 0; i < made.files.length; i++) {
        say('Writing the page: picture ' + (i + 1) + ' of ' + made.files.length);
        out.write((i ? ',' : '') + quote(made.files[i][0]) + ':"data:image/' + (extOf(made.files[i][0]) === '.png' ? 'png' : 'jpeg') + ';base64,');
        writeBase64(out, read(new File(home() + '/versions/' + made.files[i][1]), 'BINARY'));
        out.write('"');
      }
      if (!out.write('}' + empty.substring(c + 12))) throw problem('The page can\'t be saved. Is the disk full?');
    } finally { out.close(); }
    for (i = 0; i < versions.length; i++) kept.push([optionId(i), versions[i]]);
    state.pages.push({ review: made.spec.review, round: state.round, stage: [made.spec.stage.width, made.spec.stage.height], options: kept });
    while (state.pages.length > 30) state.pages.shift();
    keep();
    state = parseJson(toJson(state)); // the page keeps its versions as they are now, also when the list changes
    out.execute(); // opens it in the browser
    return decodeURI(out.name) + ', ' + (out.length / 1000000).toFixed(1) + ' MB. One file to send, any way you like.';
  }

  // ---------- the notes: the same as connect/apps/review_notes.py reads ----------

  function numbers(v, n) { if (!isArray(v) || v.length !== n) return false; for (var i = 0; i < n; i++) if (!isNumber(v[i])) return false; return true; }
  function objects(v) { var out = [], i; if (isArray(v)) for (i = 0; i < v.length; i++) if (isObject(v[i])) out.push(v[i]); return out; }

  var NOT_ONE = ' is not a feedback file from a review page. Send on the page saves one: its name ends in .feedback.json.';
  function feedbackOf(d, name) {
    if (isObject(d) && !d.options && isObject(d.data)) d = d.data; // out of a database wrapper
    if (isObject(d) && isArray(d.pages) && !d.options) throw problem(name + ' holds a whole session of several pages. On each page, use Save file and open those.');
    if (isObject(d) && (d.panels || (d.set && !d.options))) throw problem(name + ' is the review itself, not the feedback a reviewer sent back.');
    if (!isObject(d) || !isObject(d.options) || !d.review) throw problem(name + NOT_ONE);
    return d;
  }
  function stamp(d) { return String(d.sentAt || d.updatedAt || ''); }

  function shapeOf(m, w, h) { // as fractions of the picture, y down
    var kind = m.kind, pts = [], runs = [], cuts, i, j, last = 0;
    if (kind === 'pen' && isArray(m.pts)) {
      for (i = 0; i < m.pts.length; i++) if (isArray(m.pts[i]) && isNumber(m.pts[i][0]) && isNumber(m.pts[i][1])) pts.push([m.pts[i][0] / w, m.pts[i][1] / h]);
      cuts = isArray(m.cuts) ? m.cuts : [];
      for (j = 0; j < cuts.length; j++) if (isNumber(cuts[j]) && cuts[j] > last && cuts[j] < pts.length) { runs.push(pts.slice(last, cuts[j])); last = cuts[j]; }
      if (pts.length > last) runs.push(pts.slice(last));
      return runs.length ? { kind: 'pen', runs: runs } : null;
    }
    if (kind === 'arrow' && isNumber(m.x1) && isNumber(m.y1) && isNumber(m.x2) && isNumber(m.y2)) return { kind: 'arrow', points: [[m.x1 / w, m.y1 / h], [m.x2 / w, m.y2 / h]] };
    if ((kind === 'circle' || kind === 'box' || kind === 'cross') && numbers([m.x, m.y, m.w, m.h], 4)) return { kind: kind, box: [m.x / w, m.y / h, m.w / w, m.h / h] };
    if (isNumber(m.x) && isNumber(m.y)) return { kind: 'pin', points: [[m.x / w, m.y / h]] };
    return null;
  }

  // The files as they count: a merged one stands for everyone in it, a person's newest one for their older ones, what people said under a note is
  // on the note, and each picture of a set is an option of its own.
  function oneRound(docs) {
    var merged = [], has = {}, newest = {}, list = [], i, who;
    for (i = 0; i < docs.length; i++) if (docs[i].status === 'merged') merged.push(docs[i]);
    if (merged.length > 1) throw problem('These are two merged files of one round. Open only the newest one.');
    if (merged.length) {
      who = merged[0].reviewers || [];
      for (i = 0; i < who.length; i++) has['p' + oneLine(who[i]).toLowerCase()] = 1;
      for (i = 0; i < docs.length; i++) {
        who = oneLine(docs[i].reviewer);
        if (docs[i] !== merged[0] && !own(has, 'p' + who.toLowerCase())) throw problem('The merged file doesn\'t have ' + (who ? who + '\'s' : 'everyone\'s') + ' notes. Open everyone\'s own files, without the merged one.');
      }
      docs = merged;
    }
    for (i = 0; i < docs.length; i++) {
      who = 'p' + (oneLine(docs[i].reviewer).toLowerCase() || '#' + i);
      if (!own(newest, who)) { newest[who] = list.length; list.push(docs[i]); } else if (stamp(docs[i]) >= stamp(list[newest[who]])) list[newest[who]] = docs[i];
    }
    talk(list);
    for (i = 0; i < list.length; i++) list[i] = picturesApart(list[i]);
    return list;
  }
  function numberOn(m, i) { return m.n === undefined || m.n === null ? i + 1 : m.n; }
  function copy(o) { var out = {}, k; for (k in o) if (own(o, k)) out[k] = o[k]; return out; }

  function talk(all) { // puts everyone's "team" on the notes it is about: replies, and whether they are settled
    var docs = [], marks = {}, settled = [], i, j, k, id, me, list, m, t, on, who, by, r, at;
    for (i = 0; i < all.length; i++) if (all[i].status !== 'merged') docs.push(all[i]); // a merge did it already, and what it couldn't place is about no note in it
    for (i = 0; i < docs.length; i++) {
      me = oneLine(docs[i].reviewer).toLowerCase();
      for (id in docs[i].options) if (own(docs[i].options, id) && isObject(docs[i].options[id])) {
        list = objects(docs[i].options[id].marks);
        for (j = 0; j < list.length; j++) {
          marks[me + '|' + id + '#' + numberOn(list[j], j)] = list[j];
          if (list[j].id) marks[me + '|id:' + id + '/' + list[j].id] = list[j]; // together with its option: hand-written files use the same ones on every option
        }
      }
    }
    for (i = 0; i < docs.length; i++) {
      me = oneLine(docs[i].reviewer); list = objects(docs[i].team);
      for (j = 0; j < list.length; j++) {
        t = list[j]; on = /^(?:(.+):)?([^:#\s]+#\S+)$/.exec(String(t.on || '')); // a name can have a colon in it
        if (!on) continue;
        who = (oneLine(on[1]) || me).toLowerCase(); by = oneLine(t.by) || me;
        k = who + '|id:' + on[2].split('#')[0] + '/' + t.id;
        if (!own(marks, k)) k = who + '|' + on[2];
        if (!own(marks, k)) continue;
        m = marks[k]; m.thread = objects(m.thread); r = objects(t.replies);
        for (k = 0; k < r.length; k++) {
          at = m.thread.length;
          while (at > 0 && String(m.thread[at - 1].at || '') > String(r[k].at || '')) at--;
          m.thread.splice(at, 0, { by: by, text: r[k].text, at: r[k].at });
        }
        if (!isObject(t.resolved)) continue;
        for (k = 0; k < settled.length; k++) if (settled[k][0] === m) break;
        if (k === settled.length || String(t.resolved.at || '') >= String(settled[k][1].at || '')) settled[k] = [m, t.resolved];
      }
    }
    for (i = 0; i < settled.length; i++) if (settled[i][1].done) settled[i][0].resolved = settled[i][1];
  }

  function picturesApart(d) { // a review of many pictures as one where each picture is an option; what is not about one picture stays on its version
    var out, items, options = {}, apart = {}, files = {}, drawn = objects(isObject(d.state) ? d.state.marks : null), session = [], i, j, id, f, marks, m, o, x, w, h, wide;
    if (!isObject(d.set) || !isArray(d.set.items)) return d;
    function keyOf(item, version) { return version === 'set' ? item : item + '-' + version; }
    function at(item, version) {
      var key = keyOf(item, version), named = (own(options, version) && oneLine(options[version].label)) || version, file = own(files, item) ? files[item] : item;
      if (d.set.ask === 'changes') named = own({ today: 1, a: 1 }, version) ? { today: 'before', a: 'after' }[version] : version;
      if (!own(apart, key)) apart[key] = { label: version === 'set' ? file : file + ' (' + named + ')', marks: [] };
      return apart[key];
    }
    items = objects(d.set.items);
    for (i = 0; i < items.length; i++) files[items[i].id] = String(items[i].file || items[i].id);
    for (i = 0; i < drawn.length; i++) if (!drawn[i].screen) session.push(drawn[i]);
    for (id in d.options) {
      if (!own(d.options, id) || !isObject(d.options[id])) continue;
      f = options[id] = copy(d.options[id]); marks = objects(f.marks); f.marks = [];
      for (i = 0; i < marks.length; i++) {
        m = copy(marks[i]); m.n = numberOn(m, i); m.ref = id + '#' + m.n;
        if (!m.screen) { f.marks.push(m); continue; }
        o = at(String(m.screen), id); o.marks.push(m);
        if (!o.stage && numbers(m.px, 2) && numbers(m.at, 2) && Math.min(m.px[0], m.px[1], m.at[0], m.at[1]) > 0) {
          w = m.px[0] / m.at[0]; h = m.px[1] / m.at[1]; wide = Math.min(1600, Math.max(800, w));
          o.stage = [Math.round(wide), Math.max(1, Math.round(h * wide / w))];
        }
        for (j = 0; j < drawn.length; j++) if (drawn[j].screen && drawn[j].id && drawn[j].id === m.id && drawn[j].opt === id) { x = copy(drawn[j]); x.opt = keyOf(String(m.screen), id); session.push(x); }
      }
    }
    for (i = 0; i < items.length; i++) {
      x = items[i];
      if (!x.note || x.id === undefined || x.id === null) continue;
      o = at(String(x.id), d.set.ask === 'choose' ? 'set' : (d.set.ask === 'changes' ? 'a' : (d.pick || 'today')));
      o.note = ((x.verdict === 'reject' && !d.reviewers) ? 'Rejected: ' : '') + x.note; o.noteRef = 'picture#' + x.id;
    }
    for (id in apart) if (own(apart, id)) options[id] = apart[id];
    out = copy(d); delete out.set; out.options = options; out.state = { marks: session };
    return out;
  }

  function notesOf(docs) {
    var out = [], i;
    function one(d, di, me) {
      var people = isArray(d.reviewers) ? d.reviewers : null, stage = numbers(d.stage, 2) && d.stage[0] > 0 && d.stage[1] > 0 ? d.stage : [1280, 720], drawn = {}, id, f, marks, m, label, i, j, num, times, also, draw, shape, there, on, to, list, k, replies, r, tried, edits, e;
      function put(ref, option, label, who, text, meaning, times, shape, more) {
        var n = { doc: di, ref: ref, option: option, label: label, who: who, text: oneLine(text), meaning: meaning, times: times, shape: shape, on: [], resolved: false, also: [], replies: [] }, k;
        for (k in more) if (own(more, k)) n[k] = more[k];
        n.title = n.text || WORDS[meaning] + (n.on.length ? ' on ' + n.on.join(', ') : ''); n.key = di + ' ' + ref;
        out.push(n);
      }
      function whole(ref, option, label, text) {
        var lines = people ? String(text || '').split('\n') : [text], who = me, i, j, name;
        for (i = 0; i < lines.length; i++) { // a merged file writes "Name: words"; the lines after it are the same person's, and before any name nobody's
          name = '';
          if (people) for (j = 0; j < people.length; j++) if (String(people[j]).length > name.length && lines[i].indexOf(people[j] + ': ') === 0) name = String(people[j]);
          if (name) { who = oneLine(name); lines[i] = lines[i].substring(name.length + 2); }
          if (oneLine(lines[i])) put(ref, option, label, who, lines[i], 'note', [], null, {});
        }
      }
      marks = objects(isObject(d.state) ? d.state.marks : null);
      for (i = 0; i < marks.length; i++) if (!marks[i]['private']) { if (!own(drawn, marks[i].opt)) drawn[marks[i].opt] = []; drawn[marks[i].opt].push(marks[i]); }
      for (id in d.options) {
        if (!own(d.options, id) || !isObject(d.options[id])) continue;
        f = d.options[id]; label = oneLine(f.label) || id; marks = objects(f.marks); there = numbers(f.stage, 2) && f.stage[0] > 0 && f.stage[1] > 0 ? f.stage : stage;
        for (i = 0; i < marks.length; i++) {
          m = marks[i]; num = numberOn(m, i); times = []; draw = null; list = own(drawn, id) ? drawn[id] : [];
          for (j = 0; j < list.length; j++) if (m.id && list[j].id === m.id) draw = list[j];
          if (!m.id && i < list.length) draw = list[i];
          if (numbers(m.span, 2)) times.push([m.span[0], m.span[1]]); else if (isNumber(m.t)) times.push([m.t, null]);
          also = isObject(m.also) ? m.also : {};
          if (isArray(also.times)) for (j = 0; j < also.times.length; j++) if (isNumber(also.times[j])) times.push([also.times[j], null]);
          shape = m.kind !== 'span' && draw ? shapeOf(draw, there[0], there[1]) : null;
          if (!shape && m.kind !== 'span' && numbers(m.at, 2)) shape = m.kind === 'arrow' && isObject(m.to) && numbers(m.to.at, 2) ? { kind: 'arrow', points: [m.at, m.to.at] } : { kind: 'pin', points: [m.at] };
          on = []; to = m.kind === 'arrow' && isObject(m.to) ? m.to : {}; list = (to.part ? [to.part] : []).concat(isArray(m.on) ? m.on : []); // an arrow is about what it points to
          for (j = 0; j < list.length; j++) if (!/^(picture|model|page)$/.test(list[j]) && find(on, oneLine(list[j])) < 0) on.push(oneLine(list[j])); // those three stand for the whole picture
          replies = []; r = objects(m.thread); for (j = 0; j < r.length; j++) if (oneLine(r[j].text)) replies.push([oneLine(r[j].by), oneLine(r[j].text)]);
          put(m.ref || id + '#' + num, id, label, oneLine(m.by) || me, oneLine(m.label) || (isObject(m.voice) ? SPOKEN : ''), own(WORDS, m.meaning) ? m.meaning : 'note', times, shape,
            { on: on, resolved: !!m.resolved, also: isArray(also.options) ? also.options : [], replies: replies });
        }
        tried = isArray(f.retimes) ? objects(f.retimes) : (isObject(f.retime) ? [f.retime] : []);
        for (i = 0; i < tried.length; i++) {
          edits = objects(tried[i].edits);
          for (j = 0; j < edits.length; j++) {
            e = edits[j]; k = e['do'] === 'hold' ? e.at : e.from;
            put(id + '#timing', id, label, oneLine(isArray(f.retimes) ? tried[i].by : me) || me, 'Timing: ' + (e['do'] === 'hold' ? 'hold ' + sec(e.seconds) + ' s at ' + sec(e.at) + ' s' : ((e['do'] === 'cut' ? 'cut ' : '') + sec(e.from) + '-' + sec(e.to) + ' s' + (e['do'] === 'cut' ? '' : ' at ' + e.rate + '\u00d7'))),
              'change', isNumber(k) ? [[k, e['do'] !== 'hold' && isNumber(e.to) && e.to > k ? e.to : null]] : [], null, {});
          }
        }
        whole(f.noteRef || id + '#note', id, label, f.note);
      }
      whole('overall', '', '', d.overall || (isObject(d.voice) ? SPOKEN : ''));
      if (isObject(d.lastRound)) for (k in d.lastRound) if (own(d.lastRound, k) && isObject(d.lastRound[k]) && d.lastRound[k].ok === false) {
        put('last:' + k, '', '', me, 'Not settled yet from last round, ' + k + ': ' + (oneLine(d.lastRound[k].text) || 'still open'), 'change', [], null, {});
      }
    }
    function sec(v) { return isNumber(v) ? v.toFixed(2) : '?'; }
    for (i = 0; i < docs.length; i++) one(docs[i], i, oneLine(docs[i].reviewer));
    return out;
  }

  function pageFor(docs) { // what was kept when the page was made: the newest one with these versions, since a page can be made again
    var i, j, k, d, p, id, all, first = null, has;
    for (i = state.pages.length - 1; i >= 0; i--) {
      p = state.pages[i];
      if (p.review !== docs[0].review || p.round !== (docs[0].round || 1)) continue;
      first = first || p; has = {}; all = true;
      for (j = 0; j < p.options.length; j++) has[p.options[j][0]] = p.options[j][1].name;
      for (k = 0; k < docs.length; k++) for (id in docs[k].options) {
        d = docs[k].options[id];
        if (own(docs[k].options, id) && isObject(d) && !d.from && has[id] !== d.label) all = false;
      }
      if (all) return p;
    }
    return first;
  }

  function onPicture(s, stage, size) { // from a place on the page's stage to one on the picture, which sits in its middle when the versions have other sizes
    var k = Math.min(stage[0] / size[0], stage[1] / size[1]), w = size[0] * k, h = size[1] * k, out = { kind: s.kind }, i, j;
    function at(p) { return [(p[0] * stage[0] - (stage[0] - w) / 2) / w, (p[1] * stage[1] - (stage[1] - h) / 2) / h]; }
    if (s.points) { out.points = []; for (i = 0; i < s.points.length; i++) out.points.push(at(s.points[i])); }
    if (s.runs) { out.runs = []; for (i = 0; i < s.runs.length; i++) { out.runs.push([]); for (j = 0; j < s.runs[i].length; j++) out.runs[i].push(at(s.runs[i][j])); } }
    if (s.box) out.box = at(s.box).concat([s.box[2] * stage[0] / w, s.box[3] * stage[1] / h]);
    return out;
  }

  function readNotes() { // each with version (or null) and at: [[seconds in the composition, length], ...]
    var docs = state.docs, list, page, i, j, n, v, f, changed, fps, order, has = {}, spot, a, b;
    if (!docs.length) return [];
    page = pageFor(docs); list = notesOf(docs);
    if (page) for (i = 0; i < page.options.length; i++) has[page.options[i][0]] = page.options[i][1];
    spot = function (t) {
      var at = Math.floor(t * fps + 0.005 * fps + 0.000001); // page times have two decimals, so half of one is forgiven
      if (order.length) at = Number(order[Math.max(0, Math.min(order.length - 1, at))]);
      return Math.max(0, Math.min(v.files.length - 1, at)) * v.step / v.rate + v.start;
    };
    for (i = 0; i < list.length; i++) {
      n = list[i]; f = isObject(docs[n.doc].options[n.option]) ? docs[n.doc].options[n.option] : {};
      v = own(has, f.from || n.option) ? has[f.from || n.option] : null; // their own version of an option shows that option's pictures
      n.version = v; n.at = [];
      if (v && n.shape) n.shape = onPicture(n.shape, page.stage, v.size);
      if (v && v.files.length === 1) { n.at.push([v.start, 0]); continue; }
      changed = function (k) { return isObject(f.values) && own(f.values, k) ? f.values[k] : (isObject(f.tokens) && isArray(f.tokens[k]) ? f.tokens[k][1] : null); }; // the speed and order they set on the page
      fps = changed('shot-fps'); if (!isNumber(fps) || fps <= 0) fps = v ? v.rate / v.step : 0;
      order = String(changed('shot-order') || '').split(/[\s,_]+/);
      for (j = order.length - 1; j >= 0; j--) if (!order[j]) order.splice(j, 1);
      if (!/^\d*$/.test(order.join(''))) order = [];
      for (j = 0; j < n.times.length; j++) {
        a = n.times[j][0]; b = n.times[j][1];
        if (v) n.at.push([spot(a), b === null ? 0 : Math.max(0, spot(b) - spot(a))]); else n.at.push([a, b === null ? 0 : Math.max(0, b - a)]);
      }
    }
    list.sort(function (x, y) { return ((x.at.length ? x.at[0][0] : 1e9) - (y.at.length ? y.at[0][0] : 1e9)) || (x.key < y.key ? -1 : 1); });
    return list;
  }

  function openFeedback() {
    var picked = File.openDialog('Feedback files from reviewers (one or several)', $.os.indexOf('Win') >= 0 ? 'Feedback:*.json' : function (f) { return f instanceof Folder || /\.json$/i.test(f.name); }, true);
    var docs = [], i, d, who, list, names = [], page, found, seen = {}, k;
    if (!picked) return '';
    if (!isArray(picked)) picked = [picked];
    for (i = 0; i < picked.length; i++) {
      try { d = parseJson(read(picked[i], 'UTF8')); } catch (e) { throw e.known ? e : problem(decodeURI(picked[i].name) + NOT_ONE); }
      docs.push(feedbackOf(d, decodeURI(picked[i].name)));
      if (docs[i].review !== docs[0].review || (docs[i].round || 1) !== (docs[0].round || 1)) throw problem('These files are about different reviews or rounds. Open the ones of one round together.');
    }
    list = oneRound(docs);
    found = notesOf(list);
    if (!found.length) throw problem('There are no notes in ' + (list.length === 1 ? 'this file.' : 'these files.'));
    hideNotes(false);
    state.docs = list; state.answers = {}; state.show = '*';
    notes = readNotes();
    who = null; k = optionsWithNotes();
    for (i = 0; i < list.length; i++) if (list[i].pick) who = who === null || who === list[i].pick ? list[i].pick : '*';
    for (i = 0; i < k.length; i++) if (k[i][0] === who || k.length === 1) state.show = k[i][0];
    page = pageFor(list);
    if (page && state.round === (list[0].round || 1)) state.round++; // the next page is the next round
    for (i = 0; i < notes.length; i++) if (notes[i].who && !own(seen, notes[i].who)) { seen[notes[i].who] = 1; names.push(notes[i].who); }
    keep();
    return notes.length + (notes.length === 1 ? ' note' : ' notes') + (names.length ? ' from ' + names.join(', ') : '') + '.' + (page ? '' : ' This list didn\'t make that page, so times count from the start of the open composition.') + ' ' + putNotes();
  }

  function optionsWithNotes() {
    var out = [], seen = {}, i;
    for (i = 0; i < notes.length; i++) if (notes[i].option && !own(seen, notes[i].option)) { seen[notes[i].option] = 1; out.push([notes[i].option, notes[i].label]); }
    out.sort(function (a, b) { return a[0] === 'today' ? -1 : (b[0] === 'today' ? 1 : (a[0].length - b[0].length) || (a[0] < b[0] ? -1 : 1)); });
    return out;
  }
  function shownNotes() {
    var out = [], i, n;
    for (i = 0; i < notes.length; i++) { n = notes[i]; if (state.show === '*' || !n.option || n.option === state.show || find(n.also, state.show) >= 0) out.push(n); }
    return out;
  }
  function isDone(n) { return own(state.answers, n.key) ? !!state.answers[n.key].done : n.resolved; }
  function lineOf(n, most) { return (n.who ? n.who + ': ' : '') + cut(n.title, most) + ' (' + n.ref + ')'; }

  // ---------- the composition ----------

  function hideNotes(group) {
    var i, j, c, m;
    if (group) app.beginUndoGroup('Remove review notes');
    try {
      for (i = 1; i <= app.project.numItems; i++) {
        c = app.project.item(i);
        if (!(c instanceof CompItem)) continue;
        for (j = c.layers.length; j >= 1; j--) if (c.layer(j).comment === TAG) { c.layer(j).locked = false; c.layer(j).remove(); }
        m = c.markerProperty;
        if (state.markers.length) for (j = m.numKeys; j >= 1; j--) if (find(state.markers, m.keyValue(j).comment) >= 0) m.removeKey(j);
      }
      state.markers = [];
    } finally { if (group) app.endUndoGroup(); }
  }

  function runsOf(s, w, h) { // the drawing as paths in the composition's pixels: [{ points, closed, oval }]
    var out = [], i, j, p, b, a, way, size = Math.max(10, w / 60);
    function at(q) { return [q[0] * w, q[1] * h]; }
    if (s.kind === 'pen') for (i = 0; i < s.runs.length; i++) { p = []; for (j = 0; j < s.runs[i].length; j++) p.push(at(s.runs[i][j])); if (p.length === 1) p.push([p[0][0] + 1, p[0][1]]); out.push({ points: p }); }
    else if (s.kind === 'arrow') {
      a = at(s.points[0]); b = at(s.points[1]); way = Math.atan2(b[1] - a[1], b[0] - a[0]);
      out.push({ points: [a, b] }, { points: [[b[0] + Math.cos(way + 2.6) * size, b[1] + Math.sin(way + 2.6) * size], b, [b[0] + Math.cos(way - 2.6) * size, b[1] + Math.sin(way - 2.6) * size]] });
    } else if (s.box) {
      a = at([s.box[0], s.box[1]]); b = at([s.box[0] + s.box[2], s.box[1] + s.box[3]]);
      if (s.kind === 'circle') out.push(oval(a, b));
      else if (s.kind === 'box') out.push({ points: [a, [b[0], a[1]], b, [a[0], b[1]]], closed: true });
      else out.push({ points: [a, b] }, { points: [[b[0], a[1]], [a[0], b[1]]] });
    } else { a = at(s.points[0]); size *= 0.6; out.push(oval([a[0] - size, a[1] - size], [a[0] + size, a[1] + size])); }
    return out;
  }
  function oval(a, b) {
    var x = (a[0] + b[0]) / 2, y = (a[1] + b[1]) / 2, k = 0.5523, rx = (b[0] - a[0]) / 2 * k, ry = (b[1] - a[1]) / 2 * k; // four curves that make a circle
    return { points: [[x, a[1]], [b[0], y], [x, b[1]], [a[0], y]], closed: true, ins: [[-rx, 0], [0, -ry], [rx, 0], [0, ry]], outs: [[rx, 0], [0, ry], [-rx, 0], [0, -ry]] };
  }
  function draw(comp, n, t, long) { // a guide layer: it shows while you work and never renders
    var layer = comp.layers.addShape(), contents, runs = runsOf(n.shape, comp.width, comp.height), i, shape, stroke, inside;
    layer.name = cut(lineOf(n, 120), 160); layer.comment = TAG; layer.guideLayer = true; layer.label = LABEL[n.meaning];
    layer.inPoint = t; layer.outPoint = t + Math.max(long, comp.frameDuration);
    layer.property('ADBE Transform Group').property('ADBE Position').setValue([0, 0]);
    layer.property('ADBE Root Vectors Group').addProperty('ADBE Vector Group');
    // asked for again each time: adding a property makes the ones got before it unusable
    inside = function () { return layer.property('ADBE Root Vectors Group').property(1).property('ADBE Vectors Group'); };
    for (i = 0; i < runs.length; i++) {
      shape = new Shape(); shape.vertices = runs[i].points; shape.closed = !!runs[i].closed;
      if (runs[i].ins) { shape.inTangents = runs[i].ins; shape.outTangents = runs[i].outs; }
      contents = inside().addProperty('ADBE Vector Shape - Group');
      contents.property('ADBE Vector Shape').setValue(shape);
    }
    stroke = inside().addProperty('ADBE Vector Graphic - Stroke');
    stroke.property('ADBE Vector Stroke Color').setValue(RGB[n.meaning].concat([1]));
    stroke.property('ADBE Vector Stroke Width').setValue(Math.max(2, comp.width / 320));
  }

  function putNotes() { // the open notes that are shown, in place of the ones from before
    var list = shownNotes(), i, j, k, n, comp, markers, frame, t, m, words, put = 0, drawn = 0, busy;
    app.beginUndoGroup('Review notes');
    try {
      hideNotes(false);
      for (i = 0; i < list.length; i++) {
        n = list[i];
        if (isDone(n) || !n.at.length) continue;
        comp = compOf(n.version); markers = comp.markerProperty; frame = comp.frameDuration;
        for (j = 0; j < n.at.length; j++) {
          t = Math.round(n.at[j][0] / frame) * frame;
          if (n.shape) { draw(comp, n, t, n.at[j][1]); drawn++; }
          for (busy = true; busy;) { // one marker on a frame: writing over it would lose it
            busy = false;
            if (markers.numKeys) { k = markers.nearestKeyIndex(t); if (Math.abs(markers.keyTime(k) - t) < frame / 2) { t += frame; busy = true; } }
          }
          words = lineOf(n, 2000); m = new MarkerValue(words); m.duration = n.at[j][1];
          try { m.label = LABEL[n.meaning]; } catch (e) { /* After Effects before 16.0 has no marker colors */ }
          markers.setValueAtTime(t, m); put++;
          if (find(state.markers, words) < 0) state.markers.push(words);
        }
      }
    } finally { app.endUndoGroup(); keep(); }
    return put ? put + (put === 1 ? ' marker' : ' markers') + (drawn ? ' and ' + drawn + (drawn === 1 ? ' drawing' : ' drawings') : '') + ' in the composition.' : '';
  }

  function goTo(n) {
    if (!n.at.length) return;
    var comp = compOf(n.version);
    comp.openInViewer();
    comp.time = Math.max(0, Math.min(comp.duration - comp.frameDuration, n.at[0][0]));
  }

  // ---------- the answers ----------

  function answerOf(done, text) {
    var m;
    text = String(text || '').replace(/^\s+|\s+$/g, '');
    if (done) return { status: 'done', text: text || 'Done.' };
    if (!text) return null;
    m = /^won['\u2019]?t do\b[:.,]?\s*/i.exec(text);
    if (m) return { status: 'wontdo', text: text.substring(m[0].length) || 'Won\'t do.' };
    return { status: /\?$/.test(text) ? 'question' : 'answered', text: text };
  }
  function writeReplies() {
    var i, j, n, a, d, doc, any, count = 0, folder, who;
    for (i = 0; i < state.docs.length; i++) {
      d = state.docs[i]; any = false;
      doc = { format: 'betterartifacts.reply/1.0', review: d.review, round: d.round || 1, replies: {} };
      for (j = 0; j < notes.length; j++) {
        n = notes[j]; a = n.doc === i && own(state.answers, n.key) ? answerOf(state.answers[n.key].done, state.answers[n.key].text) : null;
        if (a && n.ref.indexOf('last:') !== 0) { doc.replies[n.ref] = a; any = true; }
      }
      if (!any) continue;
      folder = folder || folderAt(home() + '/replies'); who = oneLine(d.reviewer);
      save(new File(folder.fsName + '/' + slug(d.review) + '-r' + doc.round + (who && state.docs.length > 1 ? '-' + slug(who) : '') + '.reply.json'), toJson(doc));
      count++;
    }
    if (!count) throw problem('Tick Done or write an answer on a note first.');
    return count + (count === 1 ? ' reply' : ' replies') + ' written to ' + folder.fsName + '. Send each reviewer theirs: they drop it on their review page (or use its \u00b7\u00b7\u00b7 menu, Open a feedback file).';
  }

  // ---------- the panel ----------

  function say(words) { ui.said.text = words; try { ui.window.update(); } catch (e) { /* a docked panel redraws by itself */ } }
  function run(act) { // every button ends here: a problem is told in words, and the panel shows what is kept
    if (filling) return;
    try {
      if (open()) fill(true);
      var said = act();
      fill(false);
      if (said) say(said);
    } catch (e) {
      say(e.known ? e.message : '');
      alert(e.known ? e.message : 'That didn\'t work: ' + e.message + (e.line ? ' (line ' + e.line + ')' : ''), 'Review');
    }
  }
  function keepFields() { state.title = oneLine(ui.title.text) || state.title; state.question = oneLine(ui.question.text); state.round = Math.max(1, parseInt(ui.round.text, 10) || 1); }
  function chosen() { return ui.notes.selection ? rows[ui.notes.selection.index] : null; }

  function fill(fields) {
    var i, n, item, opts, at = ui.versions.selection ? ui.versions.selection.index : 0, was = chosen(), list = state[state.kind], sel = 0;
    filling = true;
    try {
      ui.kind.removeAll(); ui.kind.add('item', 'Pictures (' + state.pictures.length + ')'); ui.kind.add('item', 'Clips (' + state.clips.length + ')');
      ui.kind.selection = state.kind === 'clips' ? 1 : 0;
      ui.versions.removeAll();
      for (i = 0; i < list.length; i++) ui.versions.add('item', list[i].name + '   ' + list[i].detail);
      if (list.length) ui.versions.selection = Math.min(at, list.length - 1);
      if (fields) { ui.title.text = state.title; ui.question.text = state.question; }
      ui.round.text = String(state.round);
      opts = optionsWithNotes(); ui.show.removeAll(); ui.show.add('item', 'All versions');
      for (i = 0; i < opts.length; i++) { ui.show.add('item', opts[i][1] === '-' ? ' -' : opts[i][1]); if (opts[i][0] === state.show) sel = i + 1; }
      ui.show.selection = sel;
      rows = shownNotes(); ui.notes.removeAll(); sel = 0;
      for (i = 0; i < rows.length; i++) {
        n = rows[i];
        item = ui.notes.add('item', n.at.length ? timeToCurrentFormat(n.at[0][0], n.version ? n.version.rate : 25) : ' ');
        item.subItems[0].text = n.who || ' '; item.subItems[1].text = (isDone(n) ? '\u2713 ' : '') + WORDS[n.meaning] + ': ' + n.title;
        if (was && was.key === n.key) sel = i;
      }
      if (rows.length) ui.notes.selection = sel;
      showNote();
    } finally { filling = false; }
  }
  function showNote() {
    var n = ui.on = chosen(), words = [], i;
    ui.done.enabled = ui.reply.enabled = !!n;
    ui.done.value = !!n && isDone(n);
    ui.reply.text = n && own(state.answers, n.key) ? state.answers[n.key].text : '';
    if (n) {
      words.push((n.who ? n.who + ': ' : '') + (n.text || '(no words)'));
      for (i = 0; i < n.replies.length; i++) words.push('    ' + (n.replies[i][0] || 'Someone') + ': ' + n.replies[i][1]);
      words.push(WORDS[n.meaning] + (n.label ? ' on ' + n.label : '') + ', ' + n.ref);
    }
    ui.words.text = words.join('\n');
  }
  function answered() {
    var n = ui.on, was;
    if (!n) return '';
    was = isDone(n);
    if (was === ui.done.value && ui.reply.text === (own(state.answers, n.key) ? state.answers[n.key].text : '')) return '';
    state.answers[n.key] = { done: ui.done.value, text: ui.reply.text };
    if (was !== ui.done.value) return putNotes();
    keep();
    return '';
  }
  function move(by) {
    var list = state[state.kind], at = ui.versions.selection ? ui.versions.selection.index : -1, v;
    if (at < 0 || at + by < 0 || at + by >= list.length) return;
    v = list.splice(at, 1)[0]; list.splice(at + by, 0, v); keep();
    filling = true; ui.versions.selection = at + by; filling = false;
  }

  function build() {
    var w = host instanceof Panel ? host : new Window('palette', 'Review', undefined, { resizeable: true }), g;
    function group(parent) { var x = parent.add('group'); x.orientation = 'row'; x.alignment = ['fill', 'top']; x.alignChildren = ['left', 'center']; return x; }
    function button(parent, text, act, tip) { var b = parent.add('button', undefined, text); b.helpTip = tip || ''; b.onClick = function () { run(act); }; return b; }
    function field(parent, name, chars) { parent.add('statictext', undefined, name); var f = parent.add('edittext', undefined, ''); f.characters = chars; return f; }
    ui.window = w; w.orientation = 'column'; w.alignChildren = ['fill', 'top']; w.spacing = 6; w.margins = 8;
    g = group(w);
    button(g, 'Add this frame', function () { keepFields(); return add('pictures'); }, 'Keep the frame you see as a version');
    button(g, 'Add the work area', function () { keepFields(); return add('clips'); }, 'Keep the work area as a version that plays');
    ui.kind = g.add('dropdownlist', undefined, []); ui.kind.preferredSize.width = 110;
    ui.kind.onChange = function () { run(function () { state.kind = ui.kind.selection && ui.kind.selection.index ? 'clips' : 'pictures'; keep(); }); };
    ui.versions = w.add('listbox', undefined, []); ui.versions.preferredSize = [380, 90];
    ui.versions.helpTip = 'Double-click a name to change it. The first one is Today, the others are what you propose';
    ui.versions.onDoubleClick = function () { run(function () { var v = ui.versions.selection ? state[state.kind][ui.versions.selection.index] : null, s = v ? prompt('Name of this version', v.name, 'Review') : null; if (s !== null && oneLine(s)) { v.name = oneLine(s); keep(); } }); };
    g = group(w);
    button(g, 'Up', function () { move(-1); }); button(g, 'Down', function () { move(1); });
    button(g, 'Take off the list', function () { if (ui.versions.selection) { state[state.kind].splice(ui.versions.selection.index, 1); keep(); } }, 'Its pictures stay in the folder');
    g = group(w); ui.title = field(g, 'Title', 24); ui.round = field(g, 'Round', 3);
    g = group(w); ui.question = field(g, 'Question', 32);
    g = group(w);
    button(g, 'Make the page', function () { keepFields(); return makePage(); }, 'One web page with every version in it. Nothing is uploaded');
    button(g, 'Show the folder', function () { folderAt(home()).execute(); });
    g = group(w);
    button(g, 'Bring notes in\u2026', openFeedback, 'One or several .feedback.json files that reviewers sent you');
    ui.show = g.add('dropdownlist', undefined, []); ui.show.preferredSize.width = 160;
    ui.show.onChange = function () { run(function () { var o = optionsWithNotes(), i = ui.show.selection ? ui.show.selection.index : 0; state.show = i ? o[i - 1][0] : '*'; return putNotes(); }); };
    ui.notes = w.add('listbox', undefined, [], { numberOfColumns: 3, showHeaders: true, columnTitles: ['Time', 'Who', 'Note'], columnWidths: [80, 70, 230] });
    ui.notes.preferredSize = [380, 150]; ui.notes.alignment = ['fill', 'fill'];
    ui.notes.onChange = function () { if (!filling) { showNote(); if (chosen()) run(function () { goTo(chosen()); }); } };
    ui.words = w.add('edittext', undefined, '', { multiline: true, readonly: true }); ui.words.preferredSize = [380, 60];
    g = group(w);
    ui.done = g.add('checkbox', undefined, 'Done'); ui.done.onClick = function () { run(answered); };
    ui.reply = field(g, 'Answer', 24); ui.reply.onChange = function () { run(answered); };
    g = group(w);
    button(g, 'Write replies', function () { answered(); return writeReplies(); }, 'One file for each reviewer, to send back');
    button(g, 'Remove all notes', function () { hideNotes(true); state.docs = []; state.answers = {}; state.show = '*'; notes = []; keep(); }, 'Takes out what this panel put in, and nothing of yours');
    ui.said = w.add('statictext', undefined, 'Open a saved project and add a frame.', { multiline: true }); ui.said.preferredSize = [380, 48];
    w.onResizing = w.onResize = function () { this.layout.resize(); };
    if (w instanceof Window) { w.center(); w.show(); } else { w.layout.layout(true); }
    if (app.project && app.project.file) run(function () { return ''; });
  }
  build();
})(this);
