// The pictures in a review page's own file, and where each one sits on the page's stage, so notes land on the exact spot.

const script = (html, id) => { const m = new RegExp(`<script[^>]*\\bid="${id}"[^>]*>([\\s\\S]*?)</script>`, 'i').exec(html); try { return m ? JSON.parse(m[1]) : null; } catch { return null; } };
const fromUrl = (u) => {
  const at = u.indexOf(','), head = /^data:([^;,]*)([^,]*)$/.exec(u.slice(0, Math.max(0, at)));
  if (!head) return null;
  const s = /;base64$/i.test(head[2]) ? atob(u.slice(at + 1)) : decodeURIComponent(u.slice(at + 1)), bytes = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) bytes[i] = s.charCodeAt(i);
  return { type: head[1], bytes };
};
const inside = (w, h, [x, y, W, H], cover) => { const k = cover ? Math.max(W / w, H / h) : Math.min(W / w, H / h); return [x + (W - w * k) / 2, y + (H - h * k) / 2, w * k, h * k]; };

/** What picture each option shows, by its name in the page: { id: { src, area, cover } }, or null for one that isn't a single picture. */
export function shownPictures(cfg, bare = false) {
  const edge = bare ? 0 : 20; // the panels' own margin, unless the page's style takes it off
  const [W, H] = [cfg.stage?.width || 1280, cfg.stage?.height || 720], opts = cfg.options || [], tok = (id, k, seen = []) => {
    const o = opts.find((x) => x.id === id);
    return o?.tokens?.[k] ?? (o?.extends && !seen.includes(id) ? tok(o.extends, k, [...seen, id]) : undefined) ?? opts[0]?.tokens?.[k];
  };
  const def = (k) => { const t = cfg.tokens?.[k]; return typeof t === 'string' ? /(?:^|\s)=(\S+)/.exec(t)?.[1] : t?.default; };
  return Object.fromEntries(opts.map((o) => {
    if (o.media?.type === 'image') return [o.id, { src: o.media.src, area: [0, 0, W, H] }];
    const [p] = cfg.panels || [];
    if (cfg.panels?.length !== 1 || !p.image || Object.keys(p).some((k) => ['shake', 'lut', 'popup', 'meter', 'title', 'show'].includes(k))) return [o.id, null];
    const name = /^\{([\w-]+)\}$/.exec(p.image)?.[1];
    return [o.id, { src: name ? tok(o.id, name) ?? def(name) : p.image, area: [edge, edge, W - edge * 2, H - edge * 2], cover: p.fit === 'cover' }];
  }));
}
/** What to/psd.mjs draws on, from the files someone added: a review page, or one picture. `picture` turns a file's bytes into pixels. */
export async function reviewPictures({ docs, files = [], picture, font }) {
  const stage = docs[0]?.stage || [1280, 720], out = { pictures: {}, any: null, say: [], font };
  for (const f of files) {
    if (!/\.html?$/i.test(f.name)) { const image = await picture(f.bytes, f.name); out.any = { image, rect: inside(image.width, image.height, [0, 0, ...stage]) }; continue; }
    const html = new TextDecoder().decode(f.bytes), cfg = script(html, 'rk-config'), inPage = script(html, 'rk-files') || {};
    if (!cfg?.options) throw new Error(`${f.name} is not a review page`);
    if (docs[0] && cfg.review !== docs[0].review) throw new Error(`${f.name} is the page of another review (${cfg.review}); these notes are on ${docs[0].review}`);
    const missing = [], made = new Map();
    for (const [id, p] of Object.entries(shownPictures(cfg, /\.rk-panels\s*\{[^}]*padding:\s*0\s*[;}]/.test(html)))) {
      if (!p?.src) { missing.push(id); continue; }
      const data = fromUrl(Object.hasOwn(inPage, p.src) ? inPage[p.src] : p.src);
      if (!data) { missing.push(id); continue; }
      try { if (!made.has(p.src)) made.set(p.src, await picture(data.bytes, p.src.startsWith('data:') ? 'the picture' : p.src)); } catch (e) { out.say.push(e.message); continue; }
      const image = made.get(p.src);
      out.pictures[id] = { image, rect: inside(image.width, image.height, p.area, p.cover) };
    }
    if (missing.length && missing.length === cfg.options.length) out.say.push('This page draws its options itself, so there is no picture to put under the notes: add a screenshot of the option instead.');
  }
  return out;
}
