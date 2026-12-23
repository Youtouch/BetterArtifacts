// BetterArtifacts: a review page from the open Photoshop document. File > Scripts > Browse..., and pick this file.
// It writes one web page with your layer comps, your top groups or your open documents side by side. Nothing is uploaded, and
// your document is left as it was: every picture is taken from a flattened copy.
// Keep "Review page.html" (the empty page) beside this file. ExtendScript is JavaScript from 1999: no JSON, no let, no arrows.
#target photoshop

(function () {
  var LONGEST = 3000; // pixels; a page carries its pictures inside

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
  function base64(s) {
    var ABC = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/', out = [], part = '', i, a, b, c, n = s.length;
    for (i = 0; i < n; i += 3) {
      a = s.charCodeAt(i) & 255; b = i + 1 < n ? s.charCodeAt(i + 1) & 255 : 0; c = i + 2 < n ? s.charCodeAt(i + 2) & 255 : 0;
      part += ABC.charAt(a >> 2) + ABC.charAt(((a & 3) << 4) | (b >> 4)) + (i + 1 < n ? ABC.charAt(((b & 15) << 2) | (c >> 6)) : '=') + (i + 2 < n ? ABC.charAt(c & 63) : '=');
      if (part.length > 8000) { out.push(part); part = ''; } // short pieces: ExtendScript slows down on long texts
    }
    out.push(part);
    return out.join('');
  }
  function read(file, encoding) {
    file.encoding = encoding;
    if (!file.open('r')) throw new Error('Can\'t open ' + file.fsName);
    var s = file.read();
    file.close();
    return s;
  }
  function put(text, slot, value) {
    var i = text.indexOf(slot);
    if (i < 0) throw new Error('"Review page.html" is not the empty review page that came with this script.');
    return text.substring(0, i) + value + text.substring(i + slot.length);
  }
  function slug(s) { s = String(s).toLowerCase().replace(/[^a-z0-9\u0080-\uffff]+/g, '-').replace(/^-+/, '').replace(/-+$/, ''); return s || 'picture'; }
  function plainName(doc) { return String(doc.name).replace(/\.[^.]*$/, ''); }

  // The document as it shows now, as a small file's bytes: { type, data, width, height }
  function shoot(doc, n) {
    app.activeDocument = doc;
    var copy = doc.duplicate('review ' + n, true), file, options, clear, w, h, k, data;
    try {
      if (copy.mode !== DocumentMode.RGB) copy.changeMode(ChangeMode.RGB);
      if (copy.bitsPerChannel !== BitsPerChannelType.EIGHT) copy.bitsPerChannel = BitsPerChannelType.EIGHT;
      try { copy.convertProfile('sRGB IEC61966-2.1', Intent.RELATIVECOLORIMETRIC, true, true); } catch (e) { /* a document with no profile stays as it is */ }
      w = copy.width.as('px'); h = copy.height.as('px'); k = Math.min(1, LONGEST / Math.max(w, h));
      if (k < 1) copy.resizeImage(UnitValue(Math.round(w * k), 'px'), UnitValue(Math.round(h * k), 'px'), null, ResampleMethod.BICUBICSHARPER);
      clear = !copy.activeLayer.isBackgroundLayer; // see-through parts need a .png
      file = new File(Folder.temp + '/betterartifacts-' + new Date().getTime() + '-' + n + (clear ? '.png' : '.jpg'));
      if (clear) options = new PNGSaveOptions();
      else { options = new JPEGSaveOptions(); options.quality = 11; options.embedColorProfile = true; }
      copy.saveAs(file, options, true, Extension.LOWERCASE);
      data = base64(read(file, 'BINARY'));
      file.remove();
      return { type: clear ? 'png' : 'jpg', data: data, width: Math.round(w * k), height: Math.round(h * k) };
    } finally { copy.close(SaveOptions.DONOTSAVECHANGES); }
  }

  function shots(doc, what) {
    var out = [], i, j, before, sets, was = [];
    if (what === 'comps') {
      before = doc.activeHistoryState;
      try { for (i = 0; i < doc.layerComps.length; i++) { app.activeDocument = doc; doc.layerComps[i].apply(); out.push({ label: doc.layerComps[i].name, shot: shoot(doc, i) }); } }
      finally { app.activeDocument = doc; doc.activeHistoryState = before; }
    } else if (what === 'groups') { // the lowest group first: that one is Today
      sets = doc.layerSets;
      before = doc.activeHistoryState;
      for (i = 0; i < sets.length; i++) was[i] = sets[i].visible;
      try {
        for (i = sets.length - 1; i >= 0; i--) {
          app.activeDocument = doc;
          for (j = 0; j < sets.length; j++) sets[j].visible = i === j;
          out.push({ label: sets[i].name, shot: shoot(doc, i) });
        }
      } finally { app.activeDocument = doc; for (i = 0; i < sets.length; i++) sets[i].visible = was[i]; doc.activeHistoryState = before; }
    } else if (what === 'open') {
      out.push({ label: plainName(doc), shot: shoot(doc, 0) });
      was = [];
      for (i = 0; i < app.documents.length; i++) if (app.documents[i] !== doc) was.push(app.documents[i]);
      for (i = 0; i < was.length; i++) out.push({ label: plainName(was[i]), shot: shoot(was[i], i + 1) });
      app.activeDocument = doc;
    } else out.push({ label: plainName(doc), shot: shoot(doc, 0) });
    return out;
  }

  function page(empty, title, question, list) {
    var options = [], files = [], i, j, n, id, name, spec, label;
    for (i = 0; i < list.length; i++) {
      label = list[i].label; // two comps or files of one name: Hero, Hero (2)
      for (j = 0, n = 2; j < i; j++) if (list[j].label === list[i].label) { list[i].label = label + ' (' + n++ + ')'; j = -1; }
      id = i ? String.fromCharCode(96 + i) : 'today';
      name = id + '.' + list[i].shot.type;
      options.push('{"id":' + quote(id) + ',"label":' + quote(list[i].label) + ',"summary":"","media":{"type":"image","src":' + quote(name) + '}}');
      files.push(quote(name) + ':"data:image/' + (list[i].shot.type === 'png' ? 'png' : 'jpeg') + ';base64,' + list[i].shot.data + '"');
    }
    spec = '{"format":"betterartifacts.review/1.3","maker":{},"review":' + quote(slug(title)) + ',"round":1,"title":' + quote(title) + ',"question":' + quote(question) + ',"view":"' + (list.length > 1 ? 'grid' : 'single')
      + '","stage":{"width":' + list[0].shot.width + ',"height":' + list[0].shot.height + '},"panels":[{"image":' + quote('today.' + list[0].shot.type) + ',"part":"picture"}],"options":[' + options.join(',') + ']}';
    title = title.replace(/&/g, '&amp;').replace(/</g, '&lt;');
    return put(put(put(empty, 'RK-TITLE', title), '/*RK-CONFIG*/', spec), '/*RK-FILES*/', '{' + files.join(',') + '}');
  }

  function ask(doc) {
    var ways = [], w = new Window('dialog', 'Review page'), list, title, question, row, i, words = [];
    if (doc.layerComps.length) ways.push(['comps', 'Layer comps (' + doc.layerComps.length + ')']);
    if (doc.layerSets.length > 1) ways.push(['groups', 'Top groups, one at a time (' + doc.layerSets.length + ')']);
    if (app.documents.length > 1) ways.push(['open', 'Open documents (' + app.documents.length + '); this one is Today']);
    ways.push(['one', 'This picture alone']);
    for (i = 0; i < ways.length; i++) words.push(ways[i][1]);
    w.orientation = 'column'; w.alignChildren = 'fill';
    w.add('statictext', undefined, 'Compare');
    list = w.add('dropdownlist', undefined, words); list.selection = 0;
    w.add('statictext', undefined, 'Title');
    title = w.add('edittext', undefined, plainName(doc)); title.characters = 40;
    w.add('statictext', undefined, 'What do you want to know?');
    question = w.add('edittext', undefined, 'Which one, and why?');
    row = w.add('group'); row.alignment = 'right';
    row.add('button', undefined, 'Cancel', { name: 'cancel' });
    row.add('button', undefined, 'Make the page', { name: 'ok' });
    if (w.show() !== 1) return null;
    return { what: ways[list.selection.index][0], title: title.text || plainName(doc), question: question.text || 'What should change?' };
  }

  function main() {
    if (!app.documents.length) { alert('Open a picture first.'); return; }
    var doc = app.activeDocument, empty = new File(new File($.fileName).parent + '/Review page.html'), choice, out, list, dialogs = app.displayDialogs;
    if (!empty.exists) { alert('"Review page.html" has to be beside this script. Unzip the whole folder and try again.'); return; }
    choice = ask(doc);
    if (!choice) return;
    out = File.saveDialog('Save the review page', 'Web page:*.html');
    if (!out) return;
    if (!/\.html?$/i.test(out.name)) out = new File(out.fsName + '.html');
    app.displayDialogs = DialogModes.NO;
    try {
      list = shots(doc, choice.what);
      if (list.length > 27) { alert('One page compares up to 27, so the first 27 are on it.'); list = list.slice(0, 27); }
      out.encoding = 'UTF8'; out.lineFeed = 'Unix';
      if (!out.open('w')) throw new Error('Can\'t write ' + out.fsName);
      out.write(page(read(empty, 'UTF8'), choice.title, choice.question, list));
      out.close();
    } catch (e) { alert('The page was not made.\n' + e.message); return; }
    finally { app.displayDialogs = dialogs; }
    out.execute(); // opens it in the browser
  }
  main();
})();
