// A web page as an option: makes one .html file of a page and the styles, scripts, fonts and pictures beside it, so a
// review page can hold it. Shared by the command line and the page maker, so it reads no files itself: `get(path)` gives
// { type, bytes } or null.
const TYPES = { css: 'text/css', js: 'text/javascript', mjs: 'text/javascript', wasm: 'application/wasm', mp3: 'audio/mpeg', wav: 'audio/wav', ogg: 'audio/ogg', m4a: 'audio/mp4', mp4: 'video/mp4', webm: 'video/webm', glb: 'model/gltf-binary', gltf: 'model/gltf+json', txt: 'text/plain', csv: 'text/csv', xml: 'text/xml', json: 'application/json', svg: 'image/svg+xml', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', avif: 'image/avif', ico: 'image/x-icon', woff2: 'font/woff2', woff: 'font/woff', ttf: 'font/ttf', otf: 'font/otf', mp4: 'video/mp4', webm: 'video/webm', mp3: 'audio/mpeg', wav: 'audio/wav', ogg: 'audio/ogg', m4a: 'audio/mp4', wasm: 'application/wasm' };
export const webType = (name) => TYPES[(/\.(\w+)(?:[?#].*)?$/.exec(name) || [])[1]?.toLowerCase()] || '';
export const isPage = (name) => /\.html?$/i.test(name);
const b64 = (bytes) => { let s = ''; for (let i = 0; i < bytes.length; i += 32768) s += String.fromCharCode(...bytes.subarray(i, i + 32768)); return btoa(s); };
const textOf = (bytes) => new TextDecoder().decode(bytes);
export const pageData = (html) => `data:text/html;base64,${b64(new TextEncoder().encode(html))}`;

/** "assets/a.css" as written in `from` ("site/index.html"): a path from the top, or null when it isn't a file beside it. */
export function beside(from, ref, top = '') {
  const u = String(ref).trim().replace(/&amp;/g, '&').replace(/[?#].*$/, '');
  if (!u || /^([a-z][a-z0-9+.-]*:|\/\/)/i.test(u) || /^\{/.test(u)) return null;
  const out = u[0] === '/' ? top.split('/').filter(Boolean) : from.split('/').slice(0, -1);
  let path = u; try { path = decodeURIComponent(u); } catch {}
  for (const p of path.split('/')) { if (p === '..') out.pop(); else if (p && p !== '.') out.push(p); }
  return out.join('/');
}
/**
 * Packs the page at `path`. Gives { html, missing, remote }: `missing` are files it names that aren't there, `remote` the
 * sites it loads things from (it still can, when whoever looks at it is online). `files`: every file there is, so what the
 * page's scripts load by themselves (a game's levels, pictures and sounds) goes in too; `left` says what was too much.
 */
const HOLD = 90e6, NOT_NEEDED = /(^|\/)(\.|node_modules\/)|\.(html?|map|md|ts|tsx|jsx|vue|svelte|scss|less|psd|blend|aseprite|zip)$/i;
export const BESIDE = 'https://beside.invalid/'; // what a module takes for its own address: nothing is there, the kit reads it from the page
export function packPage(path, get, files = []) {
  const missing = new Set(), remote = new Set(), used = new Set([path]), modules = new Map(), maps = {}, top = path.split('/').slice(0, -1).join('/'), short = (p) => (top && p.startsWith(`${top}/`) ? p.slice(top.length + 1) : p); let runs = false;
  // a module's own imports, by name: an import map at the top of the page says where each one is, so two can share a third
  const imports = (js, from) => js.replace(/((?:\bfrom|\bimport)\s*\(?\s*)(["'])(\.{0,2}\/[^"'\n]+)\2/g, (whole, a, q, u) => { const p = beside(from, u, top); if (p == null) { far(u); return whole; } return module(p) ? `${a}${q}rk:/${short(p)}${q}` : whole; });
  const module = (p) => {
    if (modules.has(p)) return true;
    const f = get(p); if (!f) { missing.add(p); return false; }
    used.add(p); modules.set(p, '');
    modules.set(p, imports(textOf(f.bytes), p).replace(/\bimport\.meta\.url\b/g, JSON.stringify(BESIDE + short(p))));
    return true;
  };
  const far = (u) => { const m = /^(?:https?:)?\/\/([^/?#"']+)/i.exec(String(u).trim()); if (m) remote.add(m[1].toLowerCase()); };
  const data = (from, u, deep) => { // a file beside it, as a data: address
    const p = beside(from, u, top);
    if (p == null) { far(u); return null; }
    const f = get(p);
    if (!f) { missing.add(p); return null; }
    used.add(p);
    const type = webType(p) || f.type || 'application/octet-stream';
    return `data:${type};base64,${b64(type === 'text/css' && deep < 5 ? new TextEncoder().encode(css(textOf(f.bytes), p, deep + 1)) : f.bytes)}${/#[\w-]+$/.exec(String(u))?.[0] || ''}`;
  };
  const css = (s, from, deep = 0) => s
    .replace(/@import\s+(["'])([^"']+)\1/gi, (all, q, u) => { const d = data(from, u, deep); return d ? `@import "${d}"` : all; })
    .replace(/url\(\s*(["']?)([^"')]+)\1\s*\)/gi, (all, q, u) => { if (/^(data:|#)/i.test(u.trim())) return all; const d = data(from, u, deep); return d ? `url("${d}")` : all; });
  const attr = (tag, name) => { const m = new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i').exec(tag); return m ? { all: m[0], value: m[1] ?? m[2] ?? m[3] } : null; };
  const put = (tag, name) => { const a = attr(tag, name); if (!a || !a.value || /^(data:|#|blob:)/i.test(a.value.trim())) return tag; const d = data(path, a.value, 0); return d ? tag.replace(a.all, () => ` ${name}="${d}"`) : tag; };
  const page = get(path);
  if (!page) return { html: '', missing: [path], remote: [] };
  // scripts and styles are looked at whole, so nothing inside a script is taken for a tag
  const html = textOf(page.bytes).replace(/<!--[\s\S]*?-->|<script\b[^>]*>[\s\S]*?<\/script\s*>|<style\b[^>]*>[\s\S]*?<\/style\s*>|<[a-z][\w-]*\b(?:"[^"]*"|'[^']*'|[^'">])*>/gi, (all) => {
    if (all.startsWith('<!')) return all;
    const name = /^<([\w-]+)/.exec(all)[1].toLowerCase();
    if (name === 'script') {
      const open = /^<script\b[^>]*>/i.exec(all)[0], kind = (attr(open, 'type')?.value || '').toLowerCase(), src = attr(open, 'src')?.value;
      if (kind === 'importmap') { try { Object.assign(maps, JSON.parse(all.slice(open.length).replace(/<\/script\s*>$/i, '')).imports); return ''; } catch { return all; } }
      if (!/json|template|x-/.test(kind)) runs = true;
      if (kind === 'module') {
        const p = src && beside(path, src, top);
        if (p != null && src) return module(p) ? `<script type="module">import "rk:/${short(p)}";</script>` : all;
        if (!src) return open + imports(all.slice(open.length), path);
      }
      return put(open.replace(/\s(?:integrity|crossorigin)(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+))?/gi, (x) => (beside(path, attr(open, 'src')?.value || '') ? '' : x)), 'src') + all.slice(open.length);
    }
    if (name === 'style') { const open = /^<style\b[^>]*>/i.exec(all)[0]; return open + css(all.slice(open.length), path); }
    let tag = all;
    if (name === 'link') {
      const rel = attr(tag, 'rel')?.value || '', href = attr(tag, 'href')?.value || '';
      const sheet = /^\s*stylesheet\s*$/i.test(rel) && !/\s(?:onload|disabled)\b/i.test(tag) && beside(path, href, top), at = sheet && get(sheet);
      if (at) { used.add(sheet); const keep = ['id', 'media', 'title'].map((k) => attr(tag, k)?.all || '').join(''); return `<style${keep}>${css(textOf(at.bytes), sheet).replace(/<\/(?=style)/gi, '<\\/')}</style>`; } // in the page itself: Safari holds a style sheet at a data: address back, and scripts can't read one
      if (/stylesheet|icon/i.test(rel)) { if (beside(path, href)) tag = tag.replace(/\s(?:integrity|crossorigin)(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+))?/gi, ''); return put(tag, 'href'); }
      if (/preload|prefetch|manifest/i.test(rel) && beside(path, href)) return ''; // what they load ahead is in the page now
      far(href); return tag;
    }
    if (['img', 'source', 'video', 'audio', 'input', 'track', 'embed'].includes(name)) { tag = put(put(tag, 'src'), 'poster'); const set = attr(tag, 'srcset'); if (set && !/data:/.test(set.value)) tag = tag.replace(set.all, () => ` srcset="${set.value.split(',').map((x) => { const [u, ...w] = x.trim().split(/\s+/), d = u && data(path, u, 0); return [d || u, ...w].join(' '); }).join(', ')}"`); }
    if (name === 'image' || name === 'use') tag = put(tag, 'href');
    const st = attr(tag, 'style'); if (st && /url\(/i.test(st.value)) tag = tag.replace(st.all, () => ` style="${css(st.value, path).replace(/"/g, "'")}"`);
    return tag;
  });
  // names a page gives its modules itself ("three": "./vendor/three.js", "three/addons/": "./jsm/")
  const js = (p) => `data:text/javascript;base64,${b64(new TextEncoder().encode(modules.get(p)))}`, named = {};
  for (const [k, u] of Object.entries(maps)) {
    const p = beside(path, String(u), top);
    if (p == null) { far(u); named[k] = u; } else if (k.endsWith('/')) { for (const f of files) if (f.startsWith(`${p}/`) && /\.m?js$/i.test(f) && module(f)) named[k + f.slice(p.length + 1)] = f; } else if (module(p)) named[k] = p;
  }
  for (const [k, p] of Object.entries(named)) if (modules.has(p)) named[k] = js(p);
  for (const p of modules.keys()) named[`rk:/${short(p)}`] = js(p);
  const rest = {}, left = []; let held = 0;
  if (runs) for (const p of files) {
    if (used.has(p) || modules.has(p) || NOT_NEEDED.test(p) || (top && !p.startsWith(`${top}/`))) continue;
    const f = get(p); if (!f) continue;
    if ((held += f.bytes.length) > HOLD) { left.push(p); held -= f.bytes.length; continue; }
    rest[short(p)] = `data:${webType(p) || f.type || 'application/octet-stream'};base64,${b64(f.bytes)}`;
  }
  const json = (v) => JSON.stringify(v).replace(/</g, '\\u003c');
  const first = `${Object.keys(rest).length ? `<script type="application/json" id="rk-beside">${json(rest)}</script>` : ''}${Object.keys(named).length ? `<script type="importmap">${json({ imports: named })}</script>` : ''}`;
  return { html: first ? html.slice(0, headAt(html)) + first + html.slice(headAt(html)) : html, missing: [...missing], remote: [...remote], left };
}
/** Where a page's head starts: what goes in there runs before anything of its own. */
export const headAt = (html) => /^(?:\s|<!--[\s\S]*?-->)*(?:<!doctype[^>]*>)?\s*(?:<html[^>]*>)?\s*(?:<head[^>]*>)?/i.exec(html)[0].length;
/** The panels of a review of web pages: `at` is computer, phone or both. */
export const WIDTHS = { computer: 1280, phone: 390 };
export function pagePanels(token, at = 'computer') {
  if (at === 'both') return { columns: 4, stage: { width: 1760, height: 900 }, panels: [{ page: `{${token}}`, width: WIDTHS.computer, title: 'Computer', span: 3 }, { page: `{${token}}`, width: WIDTHS.phone, title: 'Phone' }] };
  return at === 'phone' ? { columns: 1, stage: { width: 420, height: 820 }, panels: [{ page: `{${token}}`, width: WIDTHS.phone, part: 'web-page' }] } : { columns: 1, stage: { width: 1280, height: 800 }, panels: [{ page: `{${token}}`, width: WIDTHS.computer, part: 'web-page' }] };
}
