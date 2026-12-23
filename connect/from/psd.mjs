import { openPsd } from '../psd.mjs';
import { encodePng } from '../png.mjs';
import { mix, blends } from '../blend.mjs';
import { baseName, unlike, optionIds, pictureReview } from '../pictures.mjs';

const MODE = { 'norm': 'normal', 'mul ': 'multiply', 'scrn': 'screen', 'over': 'overlay', 'dark': 'darken', 'lite': 'lighten', 'div ': 'dodge', 'idiv': 'burn', 'hLit': 'hard', 'sLit': 'soft', 'diff': 'difference', 'smud': 'exclusion', 'lddg': 'add', 'fsub': 'subtract', 'fdiv': 'divide', 'hue ': 'hue', 'sat ': 'saturation', 'colr': 'color', 'lum ': 'luminosity' };
const covered = (m, x, y) => { if (!m) return 1; x -= m.x; y -= m.y; return (m.data && x >= 0 && y >= 0 && x < m.width && y < m.height ? m.data[y * m.width + x] : m.out) / 255; };
/** Layers put together from the bottom up, as Photoshop does for plain layers; what it alone can draw is added to `odd`. */
export function render(layers, W, H, odd = new Set(), to = new Uint8ClampedArray(W * H * 4)) {
  const pixels = (l) => (l.children ? { x: 0, y: 0, width: W, height: H, data: render(l.children, W, H, odd) } : l);
  const mode = (l) => { const m = l.blend === 'pass' ? 'normal' : MODE[l.blend]; if (blends(m)) return m; odd.add('some blend modes'); return 'normal'; };
  for (let i = 0; i < layers.length; i++) {
    const l = layers[i], clips = [];
    while (layers[i + 1]?.clip) clips.push(layers[++i]); // the layers clipped to this one, which show only where it is
    if (l.hidden) continue;
    for (const x of [l, ...clips.filter((c) => !c.hidden)]) for (const n of x.needs || []) odd.add(n);
    const on = clips.filter((c) => !c.hidden);
    if (l.children && l.blend === 'pass' && !on.length) { // its layers go straight onto what is below; a mask or opacity says how much of that stays
      if (l.opacity === 1 && !l.cover) { render(l.children, W, H, odd, to); continue; }
      const after = render(l.children, W, H, odd, to.slice());
      for (let k = 0; k < to.length; k += 4) {
        const m = l.opacity * covered(l.cover, (k / 4) % W, Math.floor(k / 4 / W)), a = to[k + 3] * (1 - m), b = after[k + 3] * m;
        if (a + b) for (let c = 0; c < 3; c++) to[k + c] = (to[k + c] * a + after[k + c] * b) / (a + b);
        to[k + 3] = a + b;
      }
      continue;
    }
    let own = pixels(l);
    if (l.cover) for (let k = 3; k < own.data.length; k += 4) own.data[k] *= covered(l.cover, ((k - 3) / 4) % W, Math.floor(k / 4 / W));
    if (on.length) { // they mix with it first, as if it were solid, and then all go down as one
      own = { ...own, data: own.data.slice() };
      const alpha = own.data.filter((_, k) => k % 4 === 3);
      for (let k = 3; k < own.data.length; k += 4) own.data[k] = 255;
      for (const c of on) { const p = pixels(c); mix(own.data, own.width, own.height, { ...p, x: p.x - own.x, y: p.y - own.y, opacity: c.opacity }, mode(c)); }
      for (let k = 0; k < alpha.length; k++) own.data[k * 4 + 3] = alpha[k];
    }
    mix(to, W, H, { ...own, opacity: l.opacity }, mode(l));
  }
  return to;
}

export default {
  id: 'psd', name: 'Photoshop file (.psd)', group: 'Art', guide: 'photoshop', accept: ['.psd'],
  what: 'One file\'s groups, or several files, as pictures to compare.',
  how: ['Build the page: npx github:Youtouch/BetterArtifacts build review.json out'],
  makes: 'review', then: ['Open the page, compare, and draw on the pictures.', 'Send it to anyone: it opens in a browser. Send there gives back a feedback file.'],
  options: { compare: { label: 'Compare', value: 'files', choices: ['files', 'groups'], help: 'files: each file as it was saved; groups: each top group of one file, over the layers outside them' } },
  async read({ files, options = {} }) {
    const say = [], odd = new Set(), shots = [], groups = options.compare === 'groups';
    if (!files.length) throw new Error('add a .psd file');
    if (options.compare && !['files', 'groups'].includes(options.compare)) throw new Error(`compare "${options.compare}": files or groups`);
    if (groups && files.length > 1) throw new Error('groups are compared in one file at a time');
    for (const f of files) {
      let p;
      try { p = await openPsd(f.bytes, { layers: groups }); if (!groups && !p.real) p = await openPsd(f.bytes); } catch (e) { throw new Error(`${f.name}: ${e.message}`); }
      const { width, height } = p;
      if (!groups) {
        if (!p.real) say.push(`${f.name} was saved without its finished picture, so its layers were put together here. In Photoshop, save it with Maximize Compatibility on for the exact one.`);
        shots.push({ label: baseName(f.name), width, height, icc: p.icc, data: p.real ? p.merged.data : render(p.layers, width, height, odd) });
        continue;
      }
      const tops = p.layers.filter((l) => l.children);
      if (tops.length < 2) throw new Error(`${f.name} has ${tops.length ? 'one group' : 'no groups'} at the top: put each version in a group of its own, or compare files`);
      for (const g of tops) shots.push({ label: g.name, width, height, icc: p.icc, data: render(p.layers.map((l) => (l.children ? { ...l, hidden: l !== g } : l)), width, height, odd) });
      say.push('The lowest group is Today. For another one, move its group to the bottom of the layers and save the file again.');
    }
    if (odd.size) say.push(`These layers use ${[...odd].join(', ')}, which only Photoshop draws: the picture here is without them. For the exact one, export each version as a .png.`);
    const labels = unlike(shots.map((s) => s.label)), ids = optionIds(shots.length), out = [];
    for (const [i, s] of shots.entries()) { const file = `pictures/${ids[i]}.png`; out.push({ name: file, bytes: await encodePng(s) }); Object.assign(s, { file, label: labels[i] }); }
    const review = pictureReview({ title: baseName(files[0].name), shots, width: Math.max(...shots.map((s) => s.width)), height: Math.max(...shots.map((s) => s.height)) });
    return { files: [{ name: 'review.json', text: `${JSON.stringify(review, null, 2)}\n` }, ...out], say };
  },
};
