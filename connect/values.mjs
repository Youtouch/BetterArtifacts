// Where a value lives, taken apart, for connections that write values (connect/to/css.mjs, design-tokens.mjs).
const dec = (s) => { try { return decodeURIComponent(s); } catch { return s; } };
/** "src/a.css#:root/--gap" is { kind: 'css', file, block: ':root', name: '--gap' }; other files give { kind: 'path', path: [...] }. */
export function srcOf(src) {
  const cut = String(src || '').indexOf('#');
  if (cut < 1) return { kind: '' };
  const file = dec(src.slice(0, cut)), at = dec(src.slice(cut + 1));
  if (/\.(css|pcss|scss|less)$/i.test(file)) { const i = at.lastIndexOf('/'); return { kind: 'css', file, block: i < 0 ? '' : at.slice(0, i), name: at.slice(i + 1) }; }
  if (/\.(json|tokens)$/i.test(file)) return { kind: 'path', file, path: at.replace(/\.\$value$/, '').split('.') };
  return { kind: 'other', file, name: at };
}
/** --gap for --gap, $gap and @gap; a property like padding as it is. */
export const cssName = (s) => (/^[$@]/.test(s) ? `--${s.slice(1).replace(/\./g, '-')}` : s);
export const fileSlug = (s) => String(s || '').replace(/[^\p{L}\p{N}_-]+/gu, '-').replace(/^-+|-+$/g, '') || 'review';
