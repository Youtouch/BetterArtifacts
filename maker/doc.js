// Written work as a page people can read, mark and compare: Word files, Markdown, plain text and tables (CSV). Nothing here
// touches the browser's own parsers, so the tests run it in Node.
import { unzip } from './zip.js';
export const TEXT = ['docx', 'xlsx', 'md', 'markdown', 'txt', 'csv', 'tsv'];
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const CSS = `:root{color-scheme:light}*{box-sizing:border-box}body{margin:0;background:#fff;color:#1b1e24;font:19px/1.62 Georgia,"Times New Roman",serif;padding:64px 72px 96px;overflow-wrap:break-word}
h1,h2,h3,h4,th{font-family:system-ui,-apple-system,"Segoe UI",Roboto,Arial,sans-serif;line-height:1.25;letter-spacing:-.01em}h1{font-size:36px;margin:0 0 22px}h2{font-size:26px;margin:38px 0 12px}h3{font-size:21px;margin:30px 0 8px}h4{font-size:18px;margin:24px 0 6px}
p{margin:0 0 14px}p.keep{white-space:pre-wrap}ul,ol{margin:0 0 14px;padding-left:30px}li{margin:0 0 4px}img{max-width:100%;height:auto;vertical-align:middle}hr{border:0;border-top:1px dashed #b9bec8;margin:34px 0}
blockquote{margin:0 0 14px;padding:2px 0 2px 18px;border-left:3px solid #d5d8df;color:#4d5461}pre,code{font:15px/1.5 ui-monospace,Menlo,Consolas,monospace;background:#f3f4f7;border-radius:5px}code{padding:1px 5px}pre{padding:14px 16px;overflow:auto;white-space:pre-wrap}pre code{padding:0;background:none}
table{border-collapse:collapse;margin:0 0 18px;font-size:16px;line-height:1.4}td,th{border:1px solid #d5d8df;padding:7px 11px;text-align:left;vertical-align:top}th{background:#f3f4f7}td p:last-child{margin:0}td.n{text-align:right;font-variant-numeric:tabular-nums}mark{background:#ffef9e}@media (max-width:560px){body{padding:28px 22px 60px;font-size:18px}h1{font-size:29px}}`;
const paper = (title, body) => `<!doctype html><html lang="und"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${esc(title)}</title><style>${CSS}</style><body>\n${body}\n</body></html>`;

/* ---------- Markdown: what people use in it, and nothing from it runs ---------- */
function line(s) { // inside a line: code first, so stars in it stay stars
  const kept = [], keep = (h) => `\u0000${kept.push(h) - 1}\u0000`;
  s = s.replace(/(`+)(.+?)\1/g, (_, t, c) => keep(`<code>${esc(c.trim())}</code>`)).replace(/\\([\\`*_{}[\]()#+.!~|>-])/g, (_, c) => keep(esc(c)));
  s = esc(s).replace(/!\[([^\]]*)\]\([^)]*\)/g, (_, a) => `<i>[Picture${a ? `: ${a}` : ''}]</i>`).replace(/\[([^\]]+)\]\([^)]*\)/g, '<u>$1</u>')
    .replace(/(\*\*|__)(?=\S)(.+?)(?<=\S)\1/g, '<b>$2</b>').replace(/(?<![\w*])\*(?=[^\s*])(.+?)(?<=[^\s*])\*(?![\w*])/g, '<i>$1</i>').replace(/(?<![\w_])_(?=[^\s_])(.+?)(?<=[^\s_])_(?![\w_])/g, '<i>$1</i>').replace(/~~(?=\S)(.+?)~~/g, '<s>$1</s>');
  return s.replace(/\u0000(\d+)\u0000/g, (_, i) => kept[i]);
}
function markdown(text) {
  const L = text.replace(/\r\n?/g, '\n').replace(/^---\n[\s\S]*?\n---\n/, '').split('\n'), out = []; let i = 0;
  const item = /^(\s*)([-*+]|\d+[.)])\s+(.*)$/, stop = (l) => /^\s*$|^#{1,6}\s|^\s*(```|~~~)|^\s*>|^\s*([-*_])(\s*\2){2,}\s*$/.test(l) || item.test(l), cells = (l) => l.trim().replace(/^\||\|$/g, '').split(/(?<!\\)\|/).map((x) => x.trim().replace(/\\\|/g, '|'));
  while (i < L.length) {
    const l = L[i]; let m;
    if (/^\s*$/.test(l)) { i++; continue; }
    if ((m = /^\s*(```|~~~)/.exec(l))) { const b = []; i++; while (i < L.length && !L[i].trim().startsWith(m[1])) b.push(L[i++]); i++; out.push(`<pre><code>${esc(b.join('\n'))}</code></pre>`); continue; }
    if ((m = /^(#{1,6})\s+(.*?)\s*#*\s*$/.exec(l))) { const n = Math.min(4, m[1].length); out.push(`<h${n}>${line(m[2])}</h${n}>`); i++; continue; }
    if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(l)) { out.push('<hr>'); i++; continue; }
    if (/^\s*>/.test(l)) { const b = []; while (i < L.length && /^\s*>/.test(L[i])) b.push(L[i++].replace(/^\s*> ?/, '')); out.push(`<blockquote>${markdown(b.join('\n'))}</blockquote>`); continue; }
    if (/\|/.test(l) && /^\s*\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)*\|?\s*$/.test(L[i + 1] || '') && /[-|]/.test(L[i + 1])) { const rows = [cells(l)]; i += 2; while (i < L.length && /\|/.test(L[i])) rows.push(cells(L[i++])); out.push(`<table>${rows.map((r, k) => `<tr>${rows[0].map((_, c) => (k ? `<td>${line(r[c] || '')}</td>` : `<th>${line(r[c] || '')}</th>`)).join('')}</tr>`).join('')}</table>`); continue; }
    if (item.test(l)) {
      const stack = [], close = (d) => { while (stack.length && stack.at(-1).d > d) out.push(`</li></${stack.pop().t}>`); };
      while (i < L.length && ((m = item.exec(L[i])) || (/^\s+\S/.test(L[i]) && stack.length) || (/^\s*$/.test(L[i]) && item.test(L[i + 1] || '')))) {
        if (!m) { if (L[i].trim()) out.push(` ${line(L[i].trim())}`); i++; continue; }
        const d = m[1].replace(/\t/g, '    ').length, t = /\d/.test(m[2]) ? 'ol' : 'ul'; close(d);
        if (stack.length && stack.at(-1).d === d) out.push('</li>'); else { stack.push({ d, t }); out.push(t === 'ol' && parseInt(m[2], 10) !== 1 ? `<ol start="${parseInt(m[2], 10)}">` : `<${t}>`); }
        out.push(`<li>${line(m[3]).replace(/^\[( |x)\]\s/i, (_, x) => (x === ' ' ? '\u2610 ' : '\u2611 '))}`); i++;
      }
      close(-1); continue;
    }
    const b = [l]; i++; while (i < L.length && !stop(L[i])) b.push(L[i++]);
    if (b.length > 1 && /^\s*(=+|-+)\s*$/.test(b.at(-1))) { out.push(`<h${/=/.test(b.at(-1)) ? 1 : 2}>${line(b.slice(0, -1).join(' '))}</h${/=/.test(b.at(-1)) ? 1 : 2}>`); continue; }
    out.push(`<p>${b.map((x) => line(x.trim()) + (/(  |\\)$/.test(x) ? '<br>' : '')).join('\n')}</p>`);
  }
  return out.join('\n');
}

/* ---------- tables ---------- */
function table(text, tab) {
  const s = text.replace(/\r\n?/g, '\n'), first = s.split('\n', 1)[0], sep = tab ? '\t' : [',', ';', '\t'].sort((a, b) => first.split(b).length - first.split(a).length)[0], rows = [[]]; let c = '', q = false;
  for (let i = 0; i < s.length; i++) { const x = s[i]; if (q) { if (x === '"') { if (s[i + 1] === '"') { c += '"'; i++; } else q = false; } else c += x; } else if (x === '"' && !c) q = true; else if (x === sep) { rows.at(-1).push(c); c = ''; } else if (x === '\n') { rows.at(-1).push(c); c = ''; rows.push([]); } else c += x; }
  rows.at(-1).push(c); return grid(rows);
}
function grid(rows, most = 2000) {
  const all = rows.filter((r) => r.some((x) => x?.trim())); let w = 1; for (const r of all) w = Math.max(w, r.length);
  return { body: `<table>${all.slice(0, most).map((r, k) => `<tr>${Array.from({ length: w }, (_, i) => { const v = (r[i] || '').trim(); return k ? `<td${/^[-+]?[\d.,\s]+%?$/.test(v) && v ? ' class="n"' : ''}>${esc(v)}</td>` : `<th>${esc(v)}</th>`; }).join('')}</tr>`).join('\n')}</table>`, note: all.length > most ? `It has ${all.length.toLocaleString('en-US')} rows. The first ${most.toLocaleString('en-US')} are in.` : '' };
}

/* ---------- Word ---------- */
const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const plain = (s) => s.replace(/&(#x[\da-f]+|#\d+|\w+);/gi, (m, e) => (e[0] === '#' ? String.fromCodePoint(/x/i.test(e[1]) ? parseInt(e.slice(2), 16) : +e.slice(1)) : ENT[e] ?? m));
function xml(s) {
  const top = { n: '', a: {}, k: [] }, stack = [top];
  for (const m of s.matchAll(/<(\/?)([A-Za-z][\w:.-]*)((?:\s+[\w:.-]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>|([^<]+)/g)) {
    if (m[5] !== undefined) { stack.at(-1).k.push(plain(m[5])); continue; }
    if (m[1]) { if (stack.length > 1) stack.pop(); continue; }
    const e = { n: m[2], a: {}, k: [] }; for (const a of m[3].matchAll(/([\w:.-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) e.a[a[1]] = plain(a[2] ?? a[3]);
    stack.at(-1).k.push(e); if (!m[4]) stack.push(e);
  }
  return top;
}
const kid = (e, ...path) => path.reduce((x, n) => x?.k.find((y) => y.n === n), e), kids = (e, n) => (e ? e.k.filter((y) => y.n === n) : []);
const deep = (e, n) => { for (const x of e?.k || []) if (typeof x === 'object') { if (x.n === n) return x; const y = deep(x, n); if (y) return y; } return null; };
async function word(bytes) {
  let files; try { files = new Map((await unzip(bytes)).map((f) => [f.path, f.bytes])); } catch { throw new Error('This Word file can\'t be opened. Save it again as .docx, or as a PDF.'); }
  const read = (p) => (files.has(p) ? xml(new TextDecoder().decode(files.get(p))) : null), doc = read('word/document.xml'), body = kid(doc, 'w:document', 'w:body');
  if (!body) throw new Error('This is not a Word file. Save it as .docx, or as a PDF.');
  const rels = new Map(kids(kid(read('word/_rels/document.xml.rels'), 'Relationships'), 'Relationship').map((r) => [r.a.Id, r.a.Target])), styles = new Map(), nums = new Map(), abs = new Map(), notes = new Set();
  for (const s of kids(kid(read('word/styles.xml'), 'w:styles'), 'w:style')) styles.set(s.a['w:styleId'], { name: (kid(s, 'w:name')?.a['w:val'] || '').toLowerCase(), on: kid(s, 'w:basedOn')?.a['w:val'], num: kid(s, 'w:pPr', 'w:numPr'), out: kid(s, 'w:pPr', 'w:outlineLvl')?.a['w:val'], jc: kid(s, 'w:pPr', 'w:jc')?.a['w:val'], r: kid(s, 'w:rPr'), type: s.a['w:type'] });
  const N = kid(read('word/numbering.xml'), 'w:numbering');
  for (const x of kids(N, 'w:abstractNum')) abs.set(x.a['w:abstractNumId'], kids(x, 'w:lvl').map((l) => kid(l, 'w:numFmt')?.a['w:val'])); for (const x of kids(N, 'w:num')) nums.set(x.a['w:numId'], abs.get(kid(x, 'w:abstractNumId')?.a['w:val']) || []);
  const from = (id, get) => { for (let k = 0, s = styles.get(id); s && k < 12; k++, s = styles.get(s.on)) { const v = get(s); if (v != null) return v; } return undefined; };
  const on = (p, n) => { const e = kid(p, n); return e ? !/^(0|false|none|off)$/.test(e.a['w:val'] ?? '') : undefined; };
  const run = (r, st) => {
    const p = kid(r, 'w:rPr'), cs = kid(p, 'w:rStyle')?.a['w:val'], is = (n) => on(p, n) ?? from(cs, (s) => on(s.r, n)) ?? (st.head ? undefined : from(st.id, (s) => on(s.r, n))); let h = '';
    if (is('w:vanish')) return '';
    for (const x of r.k) {
      if (typeof x !== 'object') continue; const n = x.n;
      if (n === 'w:t') h += esc(x.k.join('')); else if (n === 'w:tab') h += '&emsp;'; else if (n === 'w:br') h += x.a['w:type'] === 'page' ? '\u0001' : x.a['w:type'] === 'column' ? '' : '<br>'; else if (n === 'w:cr') h += '<br>'; else if (n === 'w:noBreakHyphen') h += '\u2011';
      else if (n === 'w:drawing' || n === 'w:pict' || n === 'mc:AlternateContent') h += image(x); else if (n === 'w:footnoteReference' || n === 'w:endnoteReference') notes.add('footnotes');
    }
    if (!h) return ''; const v = kid(p, 'w:vertAlign')?.a['w:val'], c = kid(p, 'w:color')?.a['w:val'], hi = kid(p, 'w:highlight')?.a['w:val'];
    if (is('w:b')) h = `<b>${h}</b>`; if (is('w:i')) h = `<i>${h}</i>`; if (is('w:u')) h = `<u>${h}</u>`; if (is('w:strike')) h = `<s>${h}</s>`; if (is('w:caps')) h = `<span style="text-transform:uppercase">${h}</span>`;
    if (v === 'superscript') h = `<sup>${h}</sup>`; if (v === 'subscript') h = `<sub>${h}</sub>`; if (hi && hi !== 'none') h = `<mark>${h}</mark>`; if (/^[\da-f]{6}$/i.test(c || '') && !/^0{6}$/.test(c)) h = `<span style="color:#${c}">${h}</span>`;
    return h;
  };
  const TYPE = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', svg: 'image/svg+xml' };
  const image = (x) => {
    if (x.n === 'mc:AlternateContent') { const c = kid(x, 'mc:Choice'), d = deep(c, 'w:drawing'), t = deep(c, 'w:txbxContent'); return d && deep(d, 'a:blip') ? image(d) : t ? `<br>${blocks(t.k).replace(/<\/?p[^>]*>/g, ' ')}` : ''; }
    const id = deep(x, 'a:blip')?.a['r:embed'] || deep(x, 'v:imagedata')?.a['r:id'], to = rels.get(id), path = to && (to.startsWith('/') ? to.slice(1) : `word/${to}`), b = files.get(path), type = TYPE[(/\.(\w+)$/.exec(path || '') || [])[1]?.toLowerCase()];
    if (!b || !type) { if (id) notes.add('a picture of a kind browsers don\'t show'); return ''; }
    const w = Math.round(+(deep(x, 'wp:extent')?.a.cx || 0) / 9525); let s = ''; for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode.apply(null, b.subarray(i, i + 0x8000));
    return `<img src="data:${type};base64,${btoa(s)}" alt="${esc(deep(x, 'wp:docPr')?.a.descr || '')}"${w > 0 ? ` width="${w}"` : ''}>`;
  };
  const inside = (l, st) => l.map((x) => (typeof x !== 'object' ? '' : x.n === 'w:r' ? run(x, st) : x.n === 'w:hyperlink' ? `<u>${inside(x.k, st)}</u>` : ['w:ins', 'w:smartTag', 'w:sdt', 'w:sdtContent', 'w:fldSimple', 'w:moveTo'].includes(x.n) ? inside(x.k, st) : '')).join('');
  const blocks = (l) => {
    const out = [], open = []; const close = (d) => { while (open.length > d) out.push(`</li></${open.pop()}>`); };
    for (const x of l) {
      if (typeof x !== 'object') continue;
      if (x.n === 'w:sdt') { close(0); out.push(blocks(kid(x, 'w:sdtContent')?.k || [])); continue; }
      if (x.n === 'w:tbl') { close(0); out.push(`<table>${kids(x, 'w:tr').map((r) => `<tr>${kids(r, 'w:tc').filter((c) => !kid(c, 'w:tcPr', 'w:vMerge') || kid(c, 'w:tcPr', 'w:vMerge').a['w:val'] === 'restart').map((c) => { const s = +(kid(c, 'w:tcPr', 'w:gridSpan')?.a['w:val'] || 1); return `<td${s > 1 ? ` colspan="${s}"` : ''}>${blocks(c.k)}</td>`; }).join('')}</tr>`).join('')}</table>`); continue; }
      if (x.n !== 'w:p') continue;
      const p = kid(x, 'w:pPr'), id = kid(p, 'w:pStyle')?.a['w:val'], name = from(id, (s) => (/^(heading \d|title|subtitle)$/.test(s.name) ? s.name : null)) || '', lvl = kid(p, 'w:outlineLvl')?.a['w:val'] ?? (id ? from(id, (s) => s.out) : undefined);
      const head = name === 'title' ? 1 : name === 'subtitle' ? 3 : /^heading/.test(name) ? Math.min(4, +name.slice(8) + (styles.titled ? 1 : 0)) : lvl != null && +lvl < 9 ? Math.min(4, +lvl + 1 + (styles.titled ? 1 : 0)) : 0; if (name === 'title') styles.titled = true;
      const jc = kid(p, 'w:jc')?.a['w:val'] ?? (id ? from(id, (s) => s.jc) : ''), side = { center: 'center', right: 'right', end: 'right' }[jc], h = inside(x.k, { id, head }), num = kid(p, 'w:numPr') || (id ? from(id, (s) => s.num) : null), at = +(kid(num, 'w:ilvl')?.a['w:val'] || 0), list = num && !head && nums.get(kid(num, 'w:numId')?.a['w:val']);
      for (const [k, part] of h.split('\u0001').entries()) {
        if (k) { close(0); out.push('<hr>'); } if (!part.trim() && !list) continue;
        if (list && !k) { const t = /bullet|none/.test(list[at] || 'bullet') ? 'ul' : 'ol'; close(at + 1); if (open.length === at + 1 && open[at] !== t) close(at); if (open.length === at + 1) out.push('</li>'); while (open.length <= at) { out.push(`<${t}>${open.length < at ? '<li>' : ''}`); open.push(t); } out.push(`<li>${part}`); continue; }
        close(0); const tag = head ? `h${head}` : 'p'; out.push(`<${tag}${side ? ` style="text-align:${side}"` : ''}>${part}</${tag}>`);
      }
    }
    close(0); return out.join('\n');
  };
  const h = blocks(body.k); if (!h.trim()) throw new Error('This Word file has no text in it.');
  return { body: h, note: notes.size ? `Left out: ${[...notes].join(' and ')}.` : '' };
}

/* Excel: every sheet as its values, the way the sheet shows percents and dates. Charts and colors stay behind. */
async function sheets(bytes) {
  let files; try { files = new Map((await unzip(bytes)).map((f) => [f.path, f.bytes])); } catch { throw new Error('This Excel file can\'t be opened. Save it again as .xlsx, or as CSV.'); }
  const read = (p) => (files.has(p) ? xml(new TextDecoder().decode(files.get(p))) : null), book = kid(read('xl/workbook.xml'), 'workbook'), list = kids(kid(book, 'sheets'), 'sheet'); if (!list.length) throw new Error('This is not an Excel file. Save it as .xlsx, or as CSV.');
  const rels = new Map(kids(kid(read('xl/_rels/workbook.xml.rels'), 'Relationships'), 'Relationship').map((r) => [r.a.Id, r.a.Target])), all = (e) => (e?.k || []).map((x) => (typeof x === 'string' ? x : x.n === 'rPh' ? '' : all(x))).join(''), words = kids(kid(read('xl/sharedStrings.xml'), 'sst'), 'si').map(all);
  const st = kid(read('xl/styles.xml'), 'styleSheet'), own = new Map(kids(kid(st, 'numFmts'), 'numFmt').map((f) => [f.a.numFmtId, f.a.formatCode || ''])), how = kids(kid(st, 'cellXfs'), 'xf').map((x) => { const id = x.a.numFmtId, f = (own.get(id) || '').replace(/"[^"]*"|\[[^\]]*\]|\\./g, ''); return id === '9' || id === '10' || /%/.test(f) ? '%' : (+id >= 14 && +id <= 17) || +id === 22 || /[yd]/i.test(f) ? 'day' : ''; });
  const show = (c) => {
    const v = all(kid(c, 'v')), t = c.a.t; if (t === 's') return words[+v] || ''; if (t === 'inlineStr') return all(kid(c, 'is')); if (t === 'b') return v === '1' ? 'TRUE' : 'FALSE'; if (t === 'str' || t === 'e' || v === '') return v;
    const n = +v, h = how[+(c.a.s || 0)]; return h === '%' ? `${+(n * 100).toFixed(2)}%` : h === 'day' && n > 0 ? new Date(Date.UTC(1899, 11, 30) + Math.floor(n) * 864e5).toISOString().slice(0, 10) : Number.isFinite(n) ? String(+n.toPrecision(12)) : v;
  };
  const out = [], notes = [];
  for (const s of list) {
    if (s.a.state && s.a.state !== 'visible') continue; const to = rels.get(s.a['r:id']) || '', sheet = kid(read(to.startsWith('/') ? to.slice(1) : `xl/${to}`), 'worksheet'), rows = [];
    for (const r of kids(kid(sheet, 'sheetData'), 'row')) { const l = []; for (const c of kids(r, 'c')) { const col = /^[A-Z]+/.exec(c.a.r || ''), i = col ? [...col[0]].reduce((x, y) => x * 26 + y.charCodeAt(0) - 64, 0) - 1 : l.length; if (i < 200) l[i] = show(c); } rows.push(Array.from(l, (x) => x ?? '')); }
    const g = grid(rows, 1000); if (!rows.some((r) => r.some((x) => x.trim()))) continue; out.push(`${list.length > 1 ? `<h2>${esc(s.a.name)}</h2>` : ''}${g.body}`); if (g.note) notes.push(g.note);
  }
  if (!out.length) throw new Error('This Excel file has nothing in it.'); return { body: out.join('\n'), note: notes.join(' ') };
}

/** A written file as { html, note }. */
export async function readText(bytes, name) {
  const ext = /\.(\w+)$/.exec(name)[1].toLowerCase(), title = name.replace(/\.\w+$/, ''); if (ext === 'docx') { const { body, note } = await word(bytes); return { html: paper(title, body), note }; }
  if (ext === 'xlsx') { const { body, note } = await sheets(bytes); return { html: paper(title, body), note }; }
  const wide = bytes[0] === 0xff && bytes[1] === 0xfe ? 'utf-16le' : bytes[0] === 0xfe && bytes[1] === 0xff ? 'utf-16be' : 'utf-8'; let text; try { text = new TextDecoder(wide, { fatal: true }).decode(bytes); } catch { text = new TextDecoder('windows-1252').decode(bytes); }
  if (!text.trim()) throw new Error('This file has no text in it.');
  if (ext === 'csv' || ext === 'tsv') { const { body, note } = table(text, ext === 'tsv'); return { html: paper(title, body), note }; }
  return { html: paper(title, ext === 'txt' ? text.replace(/\r\n?/g, '\n').trim().split(/\n\s*\n/).map((p) => `<p class="keep">${esc(p)}</p>`).join('\n') : markdown(text)), note: '' };
}
