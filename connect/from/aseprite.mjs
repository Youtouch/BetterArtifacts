import { readAse, playOrder } from '../ase.mjs';
import { encodePng } from '../png.mjs';
import { slug, baseName, optionIds, unlike } from '../pictures.mjs';

const WIDEST = 4096; // of a sheet, so every browser and phone can show it
/** Frame times as a frame rate and an order with repeats, which is how a review page plays a sprite: { fps, order, off (the worst miss, ms) }. */
export function asOrder(frames, times) {
  let best = null;
  for (let fps = 1; fps <= 60; fps++) {
    const n = frames.map((f) => Math.max(1, Math.round((times[f] * fps) / 1000))), off = Math.max(...frames.map((f, i) => Math.abs((n[i] * 1000) / fps - times[f])));
    if (!best || off < best.off - 0.01) best = { fps, n, off };
    if (off <= 1) break;
  }
  return { fps: best.fps, off: best.off, order: frames.flatMap((f, i) => Array(best.n[i]).fill(f)) };
}

export default {
  id: 'aseprite', name: 'Aseprite', group: 'Art', accept: ['.aseprite', '.ase'],
  what: 'Animations with their own timing, side by side: a file\'s tags, or several files.',
  how: ['Build the page: npx github:Youtouch/BetterArtifacts build review.json out', 'Step through the frames under each one, and draw on them.'],
  makes: 'review', then: ['Open the page, step through the frames under each animation, and draw on them.', 'Send it to anyone: it opens in a browser. Send there gives back a feedback file.'],
  options: { tag: { label: 'Animation (tag)', value: '', help: 'the same tag from several files; blank for all frames, or every tag of one file' } },
  async read({ files, options = {} }) {
    const say = [], want = String(options.tag || '').trim(), read = [];
    for (const f of files) try { read.push({ name: baseName(f.name), s: await readAse(f.bytes) }); } catch (e) { throw new Error(`${f.name}: ${e.message}`); }
    if (!read.length) throw new Error('add an .aseprite file');
    const all = (s) => ({ name: '', from: 0, to: s.frames.length - 1, way: 'forward' });
    const find = (s) => s.tags.find((t) => t.name === want) || s.tags.find((t) => t.name.toLowerCase() === want.toLowerCase());
    let shots; // { label, s, tag }
    if (read.length === 1 && !want && read[0].s.tags.length) shots = read[0].s.tags.map((tag) => ({ label: tag.name, s: read[0].s, tag }));
    else {
      shots = read.map(({ name, s }) => ({ label: name, s, tag: want ? find(s) : all(s) }));
      const none = shots.filter((x) => !x.tag);
      if (none.length) throw new Error(`no tag "${want}" in ${none.map((x) => x.label).join(', ')}; there is ${[...new Set(none.flatMap((x) => x.s.tags.map((t) => t.name)))].join(', ') || 'no tag at all'}`);
    }
    if (shots.length > 27) { say.push(`Only the first 27 of ${shots.length} fit on one page.`); shots.length = 27; }
    // one frame size for all: a smaller sprite stands in the middle of the bottom edge, where feet are
    const W = Math.max(...shots.map((x) => x.s.width)), H = Math.max(...shots.map((x) => x.s.height)), per = Math.max(1, Math.floor(WIDEST / W));
    const ids = optionIds(shots.length), labels = unlike(shots.map((x) => x.label)), out = [], sheets = new Map(), opts = [];
    for (const [i, { s, tag }] of shots.entries()) {
      const last = s.frames.length - 1, order = playOrder({ ...tag, from: Math.min(tag.from, last), to: Math.min(tag.to, last) });
      if (!sheets.has(s)) {
        const n = s.frames.length, cols = Math.min(per, n), rows = Math.ceil(n / cols), sheet = { width: cols * W, height: rows * H }, dx = (W - s.width) >> 1, dy = H - s.height;
        if (sheet.height > WIDEST * 4) throw new Error(`${n} frames of ${W}×${H} are too much for one sheet: use a shorter tag, or a smaller sprite`);
        sheet.data = new Uint8ClampedArray(sheet.width * sheet.height * 4);
        s.frames.forEach(({ data }, f) => { for (let y = 0; y < s.height; y++) sheet.data.set(data.subarray(y * s.width * 4, (y + 1) * s.width * 4), ((Math.floor(f / cols) * H + dy + y) * sheet.width + (f % cols) * W + dx) * 4); });
        const file = `sprites/${ids[i]}.png`;
        sheets.set(s, file); out.push({ name: file, bytes: await encodePng(sheet) });
      }
      const t = asOrder(order, s.frames.map((f) => f.ms)), ms = order.reduce((a, f) => a + s.frames[f].ms, 0);
      if (t.off > 5) say.push(`${labels[i]}: a frame's time is off by up to ${Math.round(t.off)} ms, since the page plays whole steps of 1/${t.fps} s.`);
      opts.push({ id: ids[i], label: labels[i], summary: `${order.length} frame${order.length > 1 ? 's' : ''}, ${(ms / 1000).toFixed(2)} s a loop${tag.way.startsWith('pingpong') ? ', back and forth' : tag.way === 'reverse' ? ', backwards' : ''}.`, tokens: { 'sprite-sheet': sheets.get(s), 'sprite-fps': t.fps, 'sprite-order': t.order.join(' ') } });
    }
    if (new Set(shots.map((x) => `${x.s.width}x${x.s.height}`)).size > 1) say.push('These sprites have different sizes: the smaller ones stand on the same ground line.');
    const title = read.length === 1 ? read[0].name : want ? `${want[0].toUpperCase()}${want.slice(1)}` : read[0].name;
    const review = {
      format: 'betterartifacts.review/1.0', review: slug(title), round: 1, title, question: opts.length < 2 ? 'What feels off in this animation?' : read.length > 1 ? 'Which one moves best, and what feels off?' : 'What feels off in each of these?',
      view: opts.length > 1 ? 'grid' : 'single', loop: 'auto', columns: 1, stage: { width: 960, height: 640 },
      tokens: { sprite: 'sprite @Sprite', 'sprite-scale': `1..12/1 =${Math.max(1, Math.min(12, Math.floor(Math.min(900 / W, 480 / H))))} @Sprite :Size` },
      panels: [{ sprite: 'sprite', frame: `${W}x${H}`, part: 'sprite' }], options: opts,
    };
    return { files: [{ name: 'review.json', text: `${JSON.stringify(review, null, 2)}\n` }, ...out], say };
  },
};
