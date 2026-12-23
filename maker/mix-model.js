import { slug } from './page.js';

// The data block is inert even when a track name contains a closing script tag.
export function mixPage(shell, project, kit) {
  return shell
    .replace('/*KIT*/', () => kit)
    .replace('/*PROJECT*/', () => JSON.stringify(project).replace(/</g, '\\u003c'));
}

export function trackLabels(files) {
  if (!files.length || files.length > 12) throw Error('Choose one to twelve tracks for the mixer.');
  const used = new Set();
  return files.map((file, i) => {
    const base =
      file
        .replace(/\.[^.]+$/, '')
        .trim()
        .slice(0, 28) || 'Track ' + (i + 1);
    let label = base,
      n = 1;
    while (used.has(label.toLowerCase())) label = base + ' ' + ++n;
    used.add(label.toLowerCase());
    return label;
  });
}

export function mixPlan(p, lengths) {
  const n = lengths.length;
  if (!n || n > 12 || p.tracks.length !== n || lengths.some((x) => !Number.isFinite(x) || x <= 0))
    throw Error('Check the source tracks.');
  const longest = Math.max(...lengths.map((x, i) => x + p.tracks[i].start));
  // Leave room for the largest positive shift and the last reflection.
  const duration = p.duration ?? Math.ceil((longest + 2.2) * 10) / 10;
  const focus = p.focus ?? p.tracks[p.moving].peakAt ?? lengths[p.moving] * 0.55;
  const names = p.tracks.map((t) => t.name);
  const gain = -Math.ceil(10 * Math.log10(n));
  const late = Math.round(Math.min(940, focus * 350) / 10) * 10;
  const stock = [
    ['Raw', 0, 2, 20, 0, 0, 0, 240, 0],
    ['Behind steel', 84, 6, 80, 36, 0, 0, 450, -2],
    [p.gains ? 'Footstep first' : 'Source first', 30, 2, 100, 18, 0, 14, 430, -7],
    ['Late release', 45, 2.5, 95, 29, late, 3, 180, -3],
  ].map(([name, wall, distance, width, wet, offset, duck, release, notch], i) => ({
    name,
    g: p.gains?.[i] ?? names.map(() => gain),
    reverse: false,
    wall,
    distance,
    width,
    wet,
    offset,
    duck,
    release,
    notch,
    focus,
  }));
  return { names, stock, duration, id: p.id || slug(p.title) || 'mix' };
}

export function mixWindow(focus, duration) {
  const span = Math.min(4.1, duration);
  const a = Math.min(Math.max(0, focus - span * 0.415), duration - span);
  return [a, a + span];
}

export function schedule(p, mix) {
  return p.tracks.map((t, i) => t.start + (i === p.effect || p.follow?.includes(i) ? mix.offset / 1000 : 0));
}

// Key the reduction to the marked transient even after the effect moves away.
export function dip(mix, t) {
  return Math.max(
    0,
    Math.min(1, (t - mix.focus + 0.11) / 0.06, 1 - ((t - mix.focus - 0.13) * 1000) / mix.release)
  );
}

export function channelName(i, name) {
  return String(i + 1).padStart(2, '0') + '-' + (slug(name) || 'track');
}
