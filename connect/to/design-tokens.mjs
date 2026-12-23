import { srcOf, cssName, fileSlug } from '../values.mjs';
import { hexToComponents } from '../color.mjs';

const clean = (s) => String(s).replace(/[.{}]/g, '-').replace(/^\$(?!root$)/, '');
export default {
  id: 'design-tokens', name: 'Design tokens', group: 'Code', ext: 'tokens.json', takes: 'values',
  what: 'The picked option\'s values as a design tokens file, for Style Dictionary, Tokens Studio, Figma plugins and others.',
  how: ['Add the file to your token sources after the others, so its values win.', 'If your tool wants "#ff8800" and "16px", choose the older way of writing values.', 'To change your own token file in place, use: betterartifacts apply <feedback.json>'],
  options: { values: { label: 'Values written', value: 'as objects', choices: ['as objects', 'as text'], help: 'objects are the 2025 format; text is what tools read before it' } },
  // https://www.designtokens.org/tr/drafts/format/ and /color/
  write({ docs, values, review, options }) {
    const out = {}, left = [], odd = new Set(), text = options.values === 'as text';
    if (!['as objects', 'as text'].includes(options.values)) throw new Error('values: "as objects" or "as text"');
    for (const x of values) {
      const from = srcOf(x.src), name = x.token, n = +x.value;
      let t;
      if (x.type === 'color') {
        const hex = x.value.toLowerCase(), a = hex.length === 9 ? Math.round((parseInt(hex.slice(7), 16) / 255) * 100) / 100 : 1;
        t = { $type: 'color', $value: text ? hex : { colorSpace: 'srgb', components: hexToComponents(hex, 'srgb').map((c) => Math.round(c * 1e4) / 1e4), alpha: a, hex: hex.slice(0, 7) } };
      } else if (x.type === 'number') {
        const kind = /^(px|rem)$/.test(x.unit) ? 'dimension' : /^(ms|s)$/.test(x.unit) ? 'duration' : /weight/i.test(name) && n >= 1 && n <= 1000 ? 'fontWeight' : 'number';
        t = { $type: kind, $value: ['dimension', 'duration'].includes(kind) ? (text ? `${n}${x.unit}` : { value: n, unit: x.unit }) : n };
        if (kind === 'number' && x.unit) { odd.add(x.unit); t.$description = `In ${x.unit}.`; }
      } else if (x.type === 'text' && /font|family/i.test(name) && !/size|weight/i.test(name)) {
        const list = x.value.split(',').map((s) => s.trim().replace(/^(["'])(.*)\1$/, '$2')).filter(Boolean);
        t = { $type: 'fontFamily', $value: list.length > 1 ? list : list[0] || x.value };
      } else { left.push(name); continue; }
      if (x.was) t.$description = [t.$description, `Was ${x.was}${x.type === 'number' ? x.unit : ''}.`].filter(Boolean).join(' ');
      const theme = from.kind === 'css' && !/^(:root|html|:host|@theme.*)?$/.test(from.block) ? [from.block.replace(/[^\w-]+/g, '-').replace(/^-+|-+$/g, '')] : [];
      const path = [...theme, ...(from.kind === 'path' ? from.path : [from.kind === 'css' ? cssName(from.name).replace(/^--/, '') : name])].map(clean);
      let o = out;
      path.forEach((k, i) => {
        if ('$value' in o) { const own = { ...o }; for (const y of Object.keys(o)) delete o[y]; o.$root = own; } // a token that is a group too
        if (i < path.length - 1 || (o[k] && !('$value' in o[k]))) o = o[k] ||= {}; else { o[k] = t; o = null; }
      });
      if (o) o.$root = t;
    }
    if (!Object.keys(out).length) throw new Error(`the pick changes only ${left.join(', ')}, and design tokens hold colors, sizes, times, numbers and fonts`);
    return {
      file: `${fileSlug(docs[0].review)}-r${docs[0].round}.tokens.json`,
      text: JSON.stringify(out, null, 2) + '\n',
      say: [...(left.length ? [`Left out, since the format has no type for words and switches: ${left.join(', ')}.`] : []), ...(odd.size ? [`The format has no unit ${[...odd].join(', ')}: those are plain numbers with a description.`] : []),
        ...(!review && values.some((x) => x.type === 'number') ? ['Sizes and times are plain numbers here, since feedback doesn\'t say their unit: add the review.json to the files to get px, rem or ms.'] : [])],
    };
  },
};
