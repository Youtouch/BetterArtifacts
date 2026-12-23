import { srcOf, cssName, fileSlug } from '../values.mjs';

// A block's own text back from its address: "@media (…) :root" is a rule inside a query
const wrap = (block, lines) => {
  const m = /^((?:@(?:media|supports|container|layer) (?:[^()]*\([^()]*\))*[^():.\[]*) )(\S.*)$/.exec(block), body = (pad) => lines.map((l) => `${pad}  ${l}`).join('\n');
  return m ? `${m[1].trim()} {\n  ${m[2]} {\n${body('  ')}\n  }\n}` : `${block} {\n${body('')}\n}`;
};
export default {
  id: 'css', name: 'CSS variables', group: 'Code', ext: 'css', takes: 'values',
  what: 'The picked option\'s values as CSS custom properties.',
  how: ['Load the file after your own styles, or copy the lines into them.', 'Use a value with var(--name).', 'To change the values in your own files in place, use: betterartifacts apply <feedback.json>'],
  options: { selector: { label: 'Selector', value: ':root', help: 'for values that don\'t come from a stylesheet' } },
  write({ docs, values, label, option, review, options }) {
    const blocks = new Map(), d = docs[0], calm = (s) => String(s).replace(/\*\//g, '* /').replace(/\s+/g, ' '), by = docs.map((x) => x.reviewer).filter(Boolean).join(', ');
    for (const x of values) {
      const from = srcOf(x.src), css = from.kind === 'css', name = css ? cssName(from.name) : `--${x.token}`;
      const text = css || /font|family/i.test(x.token) || x.type !== 'text' ? x.value : `"${x.value.replace(/["\\]/g, '\\$&').replace(/\n/g, '\\A ')}"`;
      const v = x.type === 'bool' && !css ? (x.value === 'true' ? '1' : '0') : `${text}${x.type === 'number' && x.unit && !text.endsWith(x.unit) ? x.unit : ''}`;
      if (/[;{}]/.test(v.replace(/"(?:[^"\\]|\\.)*"/g, ''))) throw new Error(`${x.token}: "${x.value.slice(0, 40)}" can't be written in CSS`);
      const at = (css && from.block) || options.selector || ':root';
      if (!blocks.has(at)) blocks.set(at, new Map());
      blocks.get(at).set(name, `${name}: ${v};`);
    }
    const loose = !review && values.some((x) => x.type === 'number');
    return {
      file: `${fileSlug(d.review)}-r${d.round}.css`,
      text: `/* ${calm(d.title || d.review)}, round ${d.round}: ${calm(label || option)}${by ? `, reviewed by ${calm(by)}` : ''}. Only what differs from today. */\n${[...blocks].map(([b, l]) => wrap(b, [...l.values()])).join('\n')}\n`,
      say: loose ? ['Sizes and times are plain numbers here, since feedback doesn\'t say their unit: add the review.json to the files to get px, rem or ms.'] : [],
    };
  },
};
