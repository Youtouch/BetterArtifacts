// A web page as an option: makes one .html file of a page and the styles, scripts, fonts and pictures beside it, so a
// review page can hold it. Shared by the command line and the page maker, so it reads no files itself: `get(path)` gives
// { type, bytes } or null.
const TYPES = { css: 'text/css', js: 'text/javascript', mjs: 'text/javascript', json: 'application/json', svg: 'image/svg+xml', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', avif: 'image/avif', ico: 'image/x-icon', woff2: 'font/woff2', woff: 'font/woff', ttf: 'font/ttf', otf: 'font/otf', mp4: 'video/mp4', webm: 'video/webm', mp3: 'audio/mpeg', wav: 'audio/wav', ogg: 'audio/ogg', m4a: 'audio/mp4', wasm: 'application/wasm' };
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
 * sites it loads things from (it still can, when whoever looks at it is online).
 */
export function packPage(path, get) {
  const missing = new Set(), remote = new Set(), top = path.split('/').slice(0, -1).join('/');
  const far = (u) => { const m = /^(?:https?:)?\/\/([^/?#"']+)/i.exec(String(u).trim()); if (m) remote.add(m[1].toLowerCase()); };
  const data = (from, u, deep) => { // a file beside it, as a data: address
    const p = beside(from, u, top);
    if (p == null) { far(u); return null; }
    const f = get(p);
    if (!f) { missing.add(p); return null; }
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
    if (name === 'script') { const open = /^<script\b[^>]*>/i.exec(all)[0]; return put(open.replace(/\s(?:integrity|crossorigin)(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+))?/gi, (x) => (beside(path, attr(open, 'src')?.value || '') ? '' : x)), 'src') + all.slice(open.length); }
    if (name === 'style') { const open = /^<style\b[^>]*>/i.exec(all)[0]; return open + css(all.slice(open.length), path); }
    let tag = all;
    if (name === 'link') {
      const rel = attr(tag, 'rel')?.value || '', href = attr(tag, 'href')?.value || '';
      if (/stylesheet|icon/i.test(rel)) { if (beside(path, href)) tag = tag.replace(/\s(?:integrity|crossorigin)(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+))?/gi, ''); return put(tag, 'href'); }
      if (/preload|prefetch|manifest/i.test(rel) && beside(path, href)) return ''; // what they load ahead is in the page now
      far(href); return tag;
    }
    if (['img', 'source', 'video', 'audio', 'input', 'track', 'embed'].includes(name)) { tag = put(put(tag, 'src'), 'poster'); const set = attr(tag, 'srcset'); if (set && !/data:/.test(set.value)) tag = tag.replace(set.all, () => ` srcset="${set.value.split(',').map((x) => { const [u, ...w] = x.trim().split(/\s+/), d = u && data(path, u, 0); return [d || u, ...w].join(' '); }).join(', ')}"`); }
    if (name === 'image' || name === 'use') tag = put(tag, 'href');
    const st = attr(tag, 'style'); if (st && /url\(/i.test(st.value)) tag = tag.replace(st.all, () => ` style="${css(st.value, path).replace(/"/g, "'")}"`);
    return tag;
  });
  return { html, missing: [...missing], remote: [...remote] };
}
/** The panels of a review of web pages: `at` is computer, phone or both. */
export const WIDTHS = { computer: 1280, phone: 390 };
export function pagePanels(token, at = 'computer') {
  if (at === 'both') return { columns: 4, stage: { width: 1760, height: 900 }, panels: [{ page: `{${token}}`, width: WIDTHS.computer, title: 'Computer', span: 3 }, { page: `{${token}}`, width: WIDTHS.phone, title: 'Phone' }] };
  return at === 'phone' ? { columns: 1, stage: { width: 420, height: 820 }, panels: [{ page: `{${token}}`, width: WIDTHS.phone, part: 'web-page' }] } : { columns: 1, stage: { width: 1280, height: 800 }, panels: [{ page: `{${token}}`, width: WIDTHS.computer, part: 'web-page' }] };
}
