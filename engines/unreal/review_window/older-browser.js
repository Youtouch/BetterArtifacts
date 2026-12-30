/* The browser inside Unreal is an old one: Chromium 90 (2021) in most versions. The review page is written for browsers of
   today, so this file, which runs before it, teaches the old one what is missing. In a browser that has it all it does nothing.
   Styles: light-dark(), color-mix(), :has(), @container, dvh, and moving or scaling a part by itself. Scripts: at, findLast,
   findLastIndex, Object.hasOwn. No newer syntax in here. */
(function () {
  'use strict';
  const force = window.RK_OLD_BROWSER === true, can = (p, v) => !force && window.CSS && CSS.supports && CSS.supports(p, v);
  const def = (o, k, f) => { if (!o[k]) Object.defineProperty(o, k, { value: f, writable: true, configurable: true }); };
  const last = function (f, me) { for (let i = this.length - 1; i >= 0; i--) if (f.call(me, this[i], i, this)) return i; return -1; };
  for (const P of [Array.prototype, String.prototype, Object.getPrototypeOf(Int8Array.prototype)]) {
    def(P, 'at', function (n) { n = Math.trunc(n) || 0; return this[n < 0 ? this.length + n : n]; });
    if (P !== String.prototype) { def(P, 'findLastIndex', last); def(P, 'findLast', function (f, me) { const i = last.call(this, f, me); return i < 0 ? undefined : this[i]; }); }
  }
  def(Object, 'hasOwn', (o, k) => Object.prototype.hasOwnProperty.call(o, k));

  const old = {
    ld: !can('color', 'light-dark(#fff,#000)'), mix: !can('color', 'color-mix(in srgb,red 10%,blue)'), has: !can('selector(:has(a))', ''),
    box: !can('container-type', 'inline-size'), dvh: !can('height', '1dvh'), move: !can('translate', '1px'),
  };
  if (!force && window.CSS && CSS.supports) { try { old.has = !CSS.supports('selector(:has(a))'); } catch (e) { old.has = true; } }
  if (!Object.keys(old).some((k) => old[k])) return;
  window.RKOlder = { fix: rewrite, old };

  /* ---------- a small reader of CSS: blocks and their contents, with strings and brackets respected ---------- */
  function close(s, i, open, shut) { // the index of the bracket that closes the one at i
    let deep = 0;
    for (; i < s.length; i++) {
      const c = s[i];
      if (c === '"' || c === "'") { for (i++; i < s.length && s[i] !== c; i++) if (s[i] === '\\') i++; }
      else if (c === '\\') i++;
      else if (c === open) deep++;
      else if (c === shut && !--deep) return i;
    }
    return s.length;
  }
  function split(s, by) { // on `by`, outside brackets and strings
    const out = []; let from = 0;
    for (let i = 0; i < s.length; i++) {
      const c = s[i];
      if (c === '(') i = close(s, i, '(', ')'); else if (c === '[') i = close(s, i, '[', ']');
      else if (c === '"' || c === "'") { for (i++; i < s.length && s[i] !== c; i++) if (s[i] === '\\') i++; }
      else if (c === '\\') i++;
      else if (c === by) { out.push(s.slice(from, i)); from = i + 1; }
    }
    out.push(s.slice(from)); return out;
  }
  function blocks(s) { // [{ head, body }], and at-rules without a block as { head }
    const out = []; let from = 0;
    for (let i = 0; i < s.length; i++) {
      const c = s[i];
      if (c === '(') i = close(s, i, '(', ')'); else if (c === '[') i = close(s, i, '[', ']');
      else if (c === '"' || c === "'") { for (i++; i < s.length && s[i] !== c; i++) if (s[i] === '\\') i++; }
      else if (c === '\\') i++;
      else if (c === ';') { out.push({ head: s.slice(from, i).trim() }); from = i + 1; }
      else if (c === '{') { const e = close(s, i, '{', '}'); out.push({ head: s.slice(from, i).trim(), body: s.slice(i + 1, e) }); i = e; from = e + 1; }
    }
    return out;
  }
  function calls(s, name, f) { // every name(…) in s through f(its arguments)
    let at = 0;
    while ((at = s.indexOf(name + '(', at)) >= 0) {
      const e = close(s, at + name.length, '(', ')'), made = f(split(s.slice(at + name.length + 1, e), ',').map((x) => x.trim()));
      s = s.slice(0, at) + made + s.slice(e + 1); at += made.length;
    }
    return s;
  }

  /* ---------- colors ---------- */
  const mixes = []; // { name, a, share, b }: worked out from the page's colors now, and again when they change
  function mixed(args) {
    const m = /^(.*?)\s+([\d.]+)%$/.exec(args[1] || '');
    if (!m || args.length !== 3) return args[1] || 'transparent';
    const a = m[1], share = +m[2] / 100, b = args[2];
    if (/currentcolor/i.test(a)) return 'rgba(128,128,128,' + share + ')';
    if (/var\(--c\b/.test(a)) return b; // each version's own color: the plain background instead of a tint of it
    const same = mixes.find((x) => x.a === a && x.share === share && x.b === b);
    if (same) return 'var(' + same.name + ')';
    const name = '--rk-mix-' + mixes.length; mixes.push({ name, a, share, b }); return 'var(' + name + ')';
  }
  let probe = null;
  function rgba(text) {
    if (/^transparent$/i.test(text)) return null;
    probe.style.color = ''; probe.style.color = text;
    const n = (getComputedStyle(probe).color.match(/[\d.]+/g) || [0, 0, 0]).map(Number);
    return [n[0], n[1], n[2], n[3] == null ? 1 : n[3]];
  }
  function colors() {
    if (!document.body) return;
    const root = document.documentElement, own = root.dataset.theme, dark = own ? own === 'dark' : matchMedia('(prefers-color-scheme:dark)').matches;
    if (root.dataset.rkShade !== (dark ? 'dark' : 'light')) root.dataset.rkShade = dark ? 'dark' : 'light';
    if (!mixes.length) return;
    if (!probe) { probe = document.createElement('i'); probe.hidden = true; }
    if (!probe.isConnected) document.body.append(probe);
    for (const x of mixes) {
      const a = rgba(x.a), b = rgba(x.b); let made;
      if (!a) made = 'transparent';
      else if (!b) made = 'rgba(' + a.slice(0, 3).join(',') + ',' + +(a[3] * x.share).toFixed(4) + ')';
      else made = 'rgb(' + [0, 1, 2].map((i) => Math.round(a[i] * x.share + b[i] * (1 - x.share))).join(',') + ')';
      if (x.now !== made) root.style.setProperty(x.name, x.now = made);
    }
  }

  /* ---------- parents that depend on what is in them, and rules that depend on a box's width ---------- */
  const hases = [], boxes = [], kinds = []; // { in, test, cls } · { cond, cls } · selectors of the boxes, with their name
  function hasSelector(sel) { // a:has(b) c -> a.rk-has-0 c; null when it is not one we can do
    for (let guard = 0; guard < 6; guard++) {
      const at = sel.indexOf(':has(');
      if (at < 0) return sel;
      const e = close(sel, at + 4, '(', ')'), test = sel.slice(at + 5, e), subject = sel.slice(0, at);
      let h = hases.find((x) => x.in === subject && x.test === test);
      if (!h) hases.push(h = { in: subject, test, cls: 'rk-has-' + hases.length });
      sel = subject + '.' + h.cls + sel.slice(e + 1);
    }
    return null;
  }
  function parents() {
    for (const h of hases) {
      let els; try { els = document.querySelectorAll(h.in); } catch (e) { continue; }
      const test = split(h.test, ',').map((t) => (/^\s*[>+~]/.test(t) ? ':scope ' + t : t)).join(',');
      els.forEach((el) => { let on = false; try { on = !!el.querySelector(test); } catch (e) { /* a selector this browser lacks */ } if (el.classList.contains(h.cls) !== on) el.classList.toggle(h.cls, on); });
    }
  }
  const watched = typeof ResizeObserver === 'function' ? new ResizeObserver((list) => list.forEach((x) => measure(x.target))) : null, seen = new WeakSet();
  function measure(el) {
    const w = el.clientWidth - parseFloat(getComputedStyle(el).paddingLeft || 0) - parseFloat(getComputedStyle(el).paddingRight || 0);
    for (const b of boxes) {
      const on = (b.name ? el._rkBox === b.name : true) && b.test(w);
      if (el.classList.contains(b.cls) !== on) el.classList.toggle(b.cls, on);
    }
  }
  function widths() {
    if (!watched) return;
    for (const k of kinds) document.querySelectorAll(k.sel).forEach((el) => { if (!seen.has(el)) { seen.add(el); el._rkBox = k.name; watched.observe(el); } });
  }
  function condition(text) {
    const rules = []; text.replace(/\((max|min)-width:\s*([\d.]+)px\)/g, (_, m, n) => rules.push([m, +n]));
    text.replace(/\(width\s*([<>]=?)\s*([\d.]+)px\)/g, (_, m, n) => rules.push([m[0] === '<' ? 'max' : 'min', +n + (m === '<' ? -0.01 : m === '>' ? 0.01 : 0)]));
    return rules.length ? (w) => rules.every((r) => (r[0] === 'max' ? w <= r[1] : w >= r[1])) : null;
  }

  function rewrite(css) { return rules(css.replace(/\/\*[\s\S]*?\*\//g, ''), ''); }
  function rules(css, under) { // under: the class a box around these rules must have
    let out = '';
    for (const b of blocks(css)) {
      if (b.body == null) { if (b.head) out += b.head + ';'; continue; }
      if (/^@(media|supports)/.test(b.head)) { out += b.head + '{' + rules(b.body, under) + '}'; continue; }
      if (/^@container/.test(b.head) && old.box) {
        const m = /^@container\s*([\w-]*)\s*(.*)$/.exec(b.head), test = condition(m[2]);
        if (!test) continue;
        let box = boxes.find((x) => x.name === m[1] && x.cond === m[2]);
        if (!box) boxes.push(box = { name: m[1], cond: m[2], test, cls: 'rk-box-' + boxes.length });
        out += rules(b.body, '.' + box.cls); continue;
      }
      if (b.head[0] === '@') { out += b.head + '{' + (/^@(-webkit-)?keyframes/.test(b.head) ? b.body : declarations(b.body)) + '}'; continue; }
      const sels = split(b.head, ',').map((s) => s.trim()).filter(Boolean), plain = [], made = [];
      for (const s of sels) { if (old.has && s.indexOf(':has(') >= 0) { const h = hasSelector(s); if (h) made.push(h); } else plain.push(s); }
      if (old.box) {
        const type = /(?:^|;)\s*container(-type)?\s*:\s*([^;]*)/.exec(b.body), name = type && (/^([\w-]+)\s*\//.exec(type[2]) || [])[1];
        if (type) for (const s of plain) kinds.push({ sel: s, name: name || '' });
      }
      for (const group of [plain, made]) if (group.length) out += rule(under ? group.map((s) => under + ' ' + s) : group, b.body);
    }
    return out;
  }
  function rule(sels, body) {
    let light = body, dark = '';
    if (old.ld && body.indexOf('light-dark(') >= 0) {
      light = calls(body, 'light-dark', (a) => a[0]);
      dark = split(body, ';').filter((d) => d.indexOf('light-dark(') >= 0).map((d) => calls(d, 'light-dark', (a) => a[1])).join(';');
    }
    const at = (s) => (/^:root/.test(s) ? ':root[data-rk-shade=dark]' + s.slice(5) : ':root[data-rk-shade=dark] ' + s);
    return sels.join(',') + '{' + declarations(light) + '}' + (dark ? sels.map(at).join(',') + '{' + declarations(dark) + '}' : '');
  }
  function declarations(body) {
    if (old.mix) body = calls(body, 'color-mix', mixed);
    if (old.dvh) body = body.replace(/([\d.]+)[dsl]v([hw])\b/g, '$1v$2');
    if (old.move) body = body.replace(/(^|;)\s*translate\s*:\s*([^;]+)/g, (_, a, v) => a + 'transform:translate(' + v.trim().split(/\s+(?![^(]*\))/).join(',') + ')');
    return body;
  }

  /* ---------- a part's own translate and scale: kept in its transform ---------- */
  if (old.move) {
    const P = CSSStyleDeclaration.prototype, kept = new WeakMap();
    const put = (st) => { const k = kept.get(st), pair = (v) => v.trim().split(/\s+(?![^(]*\))/); st.transform = [k.base, k.translate && 'translate(' + pair(k.translate).slice(0, 2).join(',') + ')', k.scale && k.scale !== 'none' && 'scale(' + pair(k.scale).join(',') + ')'].filter(Boolean).join(' '); };
    for (const name of ['translate', 'scale']) if (force || !(name in P)) {
      Object.defineProperty(P, name, { configurable: true, get() { const k = kept.get(this); return (k && k[name]) || ''; }, set(v) { let k = kept.get(this); if (!k) kept.set(this, k = { base: this.transform }); k[name] = v == null ? '' : String(v); put(this); } });
    }
  }

  /* ---------- keep it going ---------- */
  let due = 0;
  const work = () => { due = 0; parents(); widths(); colors(); }, soon = () => { if (!due) due = requestAnimationFrame(work); };
  const styles = (n) => { if (n.nodeName === 'STYLE' && !n._rkFixed) { n._rkFixed = true; const was = n.textContent; if (/light-dark\(|color-mix\(|:has\(|@container|\d[dsl]v[hw]\b|[;{]\s*translate:/.test(was)) n.textContent = rewrite(was); } };
  new MutationObserver((list) => {
    for (const m of list) m.addedNodes.forEach((n) => { if (n.nodeType === 1) { styles(n); if (n.firstElementChild) n.querySelectorAll('style').forEach(styles); } });
    soon();
  }).observe(document.documentElement, { subtree: true, childList: true, attributes: true, attributeFilter: ['class', 'data-theme', 'hidden', 'data-size', 'data-view'] });
  for (const e of ['change', 'input', 'focusin', 'focusout', 'click', 'resize']) addEventListener(e, soon, true);
  const mq = window.matchMedia && matchMedia('(prefers-color-scheme:dark)'); if (mq && mq.addEventListener) mq.addEventListener('change', soon);
  addEventListener('DOMContentLoaded', () => { document.querySelectorAll('style').forEach(styles); work(); });
})();
