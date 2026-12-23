import { makeCue } from './audio.js';
import { specPage } from '../tools/rounds.mjs';
import { mixPlan, mixWindow, schedule, dip, channelName } from './mix-model.js';
import { mixGraph, db, clamp, motion, wav } from './mix-engine.js';
import { zipOf } from './mix-zip.js';

const sourceHTML = '<!DOCTYPE html>' + document.documentElement.outerHTML;
const $ = (id) => document.getElementById(id),
  fmt = (t) => t.toFixed(2) + ' s',
  el = (s, h) => {
    let x = document.createElement(s);
    x.innerHTML = h;
    return x;
  };

const project = JSON.parse($('project').textContent),
  vault = !!project.gains;
const { names, stock, duration, id } = mixPlan(
  project,
  project.tracks.map((t) => t.duration)
);
const hitTime = project.focus ?? project.tracks[project.effect].peakAt;
const earliest = vault ? -1200 : -Math.floor(hitTime * 100) * 10;
const latest = vault ? 1800 : Math.floor((duration - project.tracks[project.effect].duration - .35) * 100) * 10;
const colors = names.map((_, i) => ['#88b3cb', '#d5b1fb', '#76e7bc', '#ffac65', '#f2d16e', '#f38db5'][i % 6]);
const axes = [
  ['wall', 'Door occlusion', 0, 100, 1, '%'],
  ['distance', 'Source distance', 1, 18, 0.5, ' m'],
  ['width', 'Stereo spread', 0, 100, 1, '%'],
  ['wet', 'Early reflections', 0, 60, 1, '%'],
  ['offset', 'Effect timing', earliest, latest, 10, ' ms'],
  ['duck', 'Priority duck', 0, 24, 1, ' dB'],
  ['release', 'Recovery', 80, 1300, 10, ' ms'],
  ['notch', 'Other tracks · 2 kHz', -18, 3, 1, ' dB'],
];

const moving = project.moving,
  effect = project.effect;
const start = (p) => schedule(project, p),
  pos = (p, t) => motion(project, p, t, duration);
const env = dip;
const ac = new AudioContext({ sampleRate: 48000 }),
  buffers = [];
const graph = (c, p, from, when, out, monitor = false, one = -1) =>
  mixGraph(c, p, from, when, out, { project, buffers, duration, monitor, mono, heard, one });
let [aLoop, bLoop] = mixWindow(stock[0].focus, duration);
$('title').textContent = project.title;
document.title = project.title + ' · Audio Desk';
if (vault) $('title').innerHTML = 'Vault <em>09</em>';
$('question').textContent = project.question;
$('duration').textContent = fmt(duration);
$('route').textContent = 'Moving source · ' + names[moving] + '　Drag the orange handle to retime ' + names[effect];
if (!vault) {
  $('room-label').textContent = 'STUDIO';
  $('lesson').textContent =
    'Click a waveform to seek. Set the cue where the moving source should be heard. Loop that section and compare 1–4. Drag the orange handle to move the timed track. Occlusion filters the moving source until the effect opens the door. Priority duck lowers the other tracks at the cue. Blind test randomizes direction in full stereo.';
  $('brief').textContent = 'Listen for the moving source.';
} else $('hit').firstChild.textContent = '◆ BOLT';
$('setCue').onclick = () => {
  m.focus = Math.min(at(), duration - 0.01);
  show();
};
let snapshots = structuredClone(stock),
  index = 1,
  m = snapshots[index],
  solo = new Set(),
  mute = new Set(),
  mono = false,
  blind = false,
  loop = false,
  notes = [];
const heard = (i) => !mute.has(i) && (!solo.size || solo.has(i));
let live = null,
  playing = false,
  anchor = 0,
  stopped = 0,
  ready = false;
const at = () => (playing ? clamp(0, duration, ac.currentTime - anchor) : stopped);
const bus = ac.createGain();
bus.connect(ac.destination);
const splitter = ac.createChannelSplitter(2);
bus.connect(splitter);
const meters = [0, 1].map((i) => {
    let n = ac.createAnalyser();
    n.fftSize = 2048;
    splitter.connect(n, i);
    return n;
  }),
  arr = new Float32Array(2048),
  hold = [0, 0];
function playFrom(t) {
  if (!ready) return;
  ac.resume();
  t = clamp(0, duration, t);
  if (live) live();
  if (t >= duration - 0.005) t = 0;
  const when = ac.currentTime + 0.012;
  anchor = when - t;
  playing = true;
  live = graph(ac, m, t, when, bus, true);
  $('play').textContent = 'Pause';
  $('play').classList.add('on');
}
function pause() {
  stopped = at();
  playing = false;
  if (live) live();
  live = null;
  $('play').textContent = 'Play';
  $('play').classList.remove('on');
}
function seek(t) {
  if (t < aLoop || t >= bLoop) setLoop(false);
  if (playing) playFrom(t);
  else stopped = t;
}
function setLoop(value) {
  loop = value;
  $('loop').setAttribute('aria-pressed', loop);
  $('zone').style.display = loop ? 'block' : 'none';
}
let refresh = false;
function sync() {
  if (!refresh) {
    refresh = true;
    requestAnimationFrame(() => {
      refresh = false;
      if (playing) playFrom(at());
      paint();
    });
  }
}
function tell(t) {
  $('msg').textContent = t;
}
function show() {
  [...$('presets').children].forEach((b, i) => {
    b.setAttribute('aria-pressed', i === index);
    b.lastChild.textContent =
      stock[i].name + (JSON.stringify(snapshots[i]) === JSON.stringify(stock[i]) ? '' : ' •');
  });
  for (const [k, , min, max, step, u] of axes) {
    $(k).value = m[k];
    $(k + 'Val').textContent = (k === 'offset' && m[k] > 0 ? '+' : '') + m[k] + u;
  }
  $('flip').setAttribute('aria-pressed', m.reverse);
  names.forEach((n, i) => {
    $('gain' + i).value = m.g[i];
    $('db' + i).textContent = (m.g[i] > 0 ? '+' : '') + m.g[i] + ' dB';
    $('row' + i).classList.toggle('dim', !heard(i));
    $('solo' + i).setAttribute('aria-pressed', solo.has(i));
    $('mute' + i).setAttribute('aria-pressed', mute.has(i));
  });
  [aLoop, bLoop] = mixWindow(m.focus, duration);
  $('zone').style.left = (aLoop / duration) * 100 + '%';
  $('zone').style.width = ((bLoop - aLoop) / duration) * 100 + '%';
  $('key').style.left = (m.focus / duration) * 100 + '%';
  $('cueAt').textContent = fmt(m.focus);
  const x = clamp(2, 98, ((hitTime + m.offset / 1000) / duration) * 100) + '%';
  $('hit').style.left = x;
  $('handle').style.left = x;
  sync();
}
function choose(i) {
  index = i;
  m = snapshots[i];
  show();
  tell(
    !vault
      ? [
          'Reference mix. Choose a moment and press Set cue.',
          'The moving source is filtered until the effect.',
          'Other tracks duck around the cue.',
          'The timed track starts later. Drag the orange handle to change it.',
        ][i]
      : [
          'No room reflections or ducking. Listen for the last step.',
          'The door filters the boots. Try Footstep first at 6.20 s.',
          'The hardware ducks around the step. Try changing recovery.',
          'The bolt moves later. Drag the orange handle to retime it.',
        ][i]
  );
}
stock.forEach((s, i) => {
  let b = el('button', '<kbd>' + (i + 1) + '</kbd><span></span>');
  b.onclick = () => choose(i);
  $('presets').append(b);
});
for (const [k, n, min, max, step] of axes) {
  const lab = el(
    'label',
    '<div class=kv>' +
      n +
      '<output id="' +
      k +
      'Val"></output></div><input aria-label="' +
      n +
      '" id="' +
      k +
      '" type=range min="' +
      min +
      '" max="' +
      max +
      '" step="' +
      step +
      '">'
  );
  $('controls').append(lab);
  $(k).oninput = (e) => {
    m[k] = +e.target.value;
    show();
  };
}
$('line').innerHTML = Array.from(
  { length: 12 },
  (_, i) => '<span>' + +((i * duration) / 12).toFixed(1) + 's</span>'
).join('');
names.forEach((label, i) => {
  const n = label.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('"', '&quot;');
  let row = el(
    'div',
    '<div class=strip><div class=row><b>' +
      n +
      '</b><div class=inline><button aria-label="Solo ' +
      n +
      '" id=solo' +
      i +
      '>S</button><button aria-label="Mute ' +
      n +
      '" id=mute' +
      i +
      '>M</button></div></div><div class=row><input type=range aria-label="' +
      n +
      ' gain" id=gain' +
      i +
      ' min=-36 max=14 step=1><span class=db id=db' +
      i +
      '></span></div></div><div class=lane><canvas id=wave' +
      i +
      '></canvas></div>'
  );
  row.className = 'track';
  row.querySelector('b').title = label;
  row.id = 'row' + i;
  row.style.setProperty('--c', colors[i]);
  $('tracks').append(row);
  $('gain' + i).oninput = (e) => {
    m.g[i] = +e.target.value;
    show();
  };
  for (const [k, set] of [
    ['mute', mute],
    ['solo', solo],
  ])
    $(k + i).onclick = () => {
      set.has(i) ? set.delete(i) : set.add(i);
      show();
    };
});
const wavePeaks = [];
function paint() {
  if (!ready) return;
  names.forEach((n, i) => {
    const cv = $('wave' + i),
      w = (cv.width = Math.floor(cv.clientWidth * 2)),
      h = (cv.height = cv.clientHeight * 2),
      ctx = cv.getContext('2d');
    let peaks = wavePeaks[i],
      s = start(m)[i],
      k = buffers[i].duration;
    ctx.fillStyle = colors[i] + '0a';
    ctx.fillRect((s * w) / duration, 0, (k * w) / duration, h);
    ctx.fillStyle = colors[i];
    for (let x = 0; x < w; x += 4) {
      let t = (duration * x) / w,
        j = Math.floor((t - s) * 200);
      if (j < 0 || j >= peaks.length) continue;
      let a = 0;
      for (let z = j; z < Math.min(peaks.length, j + Math.ceil((800 * duration) / w)); z++)
        a = Math.max(a, peaks[z]);
      let val =
        a *
        db(m.g[i]) *
        (i === moving
          ? db((-4 * m.wall) / 100 - 7 * Math.log2((m.distance + 2) / 4) - Math.abs(pos(m, t)) * 6)
          : db(-m.duck * env(m, t) * (project.tracks[i].bed ? 0.6 : 1)));
      let hh = clamp(1, h * 0.92, h * (0.82 + (20 * Math.log10(val + 1e-6)) / 66));
      ctx.fillRect(x, (h - hh) / 2, 3, hh);
    }
  });
  const r = $('row' + effect).getBoundingClientRect(),
    area = $('timeline').getBoundingClientRect();
  $('handle').style.top = r.top - area.top + r.height / 2 + 'px';
}
window.addEventListener('resize', paint);
function drag(o, fn) {
  o.onpointerdown = (e) => {
    if (e.button) return;
    o.setPointerCapture(e.pointerId);
    fn(e);
    o.onpointermove = fn;
  };
  o.onlostpointercapture = () => (o.onpointermove = null);
}
const pointerTime = (e) => {
  let r = $('line').getBoundingClientRect();
  return clamp(0, duration - 0.01, ((e.clientX - r.left) / r.width) * duration);
};
document.querySelectorAll('.lane').forEach((x) => drag(x, (e) => seek(pointerTime(e))));
const offset = (v) => {
  m.offset = clamp(earliest, latest, Math.round(v / 10) * 10);
  show();
};
$('handle').textContent = '↔';
drag($('handle'), (e) => offset((pointerTime(e) - hitTime) * 1000));
$('handle').onkeydown = (e) => {
  if (e.key.startsWith('Arrow')) {
    e.preventDefault();
    offset(m.offset + (e.key === 'ArrowLeft' ? -10 : 10));
  }
};
$('play').onclick = () => (playing ? pause() : playFrom(stopped));
$('back').onclick = () => seek(0);
$('loop').onclick = () => {
  setLoop(!loop);
  if (loop) playFrom(aLoop);
};
$('focus').onclick = () => {
  setLoop(false);
  playFrom(Math.max(0, hitTime - 1 + m.offset / 1000));
};
$('mono').onclick = () => {
  $('mono').setAttribute('aria-pressed', (mono = !mono));
  sync();
};
$('clear').onclick = () => {
  solo.clear();
  mute.clear();
  show();
};
$('reset').onclick = () => {
  snapshots[index] = structuredClone(stock[index]);
  choose(index);
};
$('flip').onclick = () => {
  m.reverse = !m.reverse;
  show();
};
$('blind').onclick = () => {
  $('blind').setAttribute('aria-pressed', (blind = !blind));
  $('blind').textContent = blind ? 'Show route' : 'Hide route';
  $('guard').style.visibility = blind ? 'hidden' : 'visible';
};
$('guide').onclick = () => $('help').showModal();
$('close').onclick = () => $('help').close();
function tick() {
  const t = at();
  if (playing && t >= (loop ? bLoop : duration - 0.01)) {
    if (loop) playFrom(aLoop);
    else {
      pause();
      stopped = 0;
    }
  }
  $('clock').textContent = String(Math.floor(t / 60)).padStart(2, '0') + ':' + (t % 60).toFixed(2).padStart(5, '0');
  $('cursor').style.left = (t / duration) * 100 + '%';
  if (document.activeElement !== $('note') && !$('note').value) $('stamp').textContent = fmt(t);
  let pan = pos(m, t);
  $('guard').setAttribute('transform', 'translate(' + (140 + pan * 118) + ' 62)');
  $('where').textContent = blind
    ? 'Hidden'
    : Math.abs(pan) < 0.05
    ? 'Center'
    : Math.round(Math.abs(pan) * 100) + '% ' + (pan < 0 ? 'left' : 'right');
  $('door').setAttribute(
    'transform',
    'rotate(' + -86 * clamp(0, 1, (t - (project.opening ?? m.focus) - m.offset / 1000) / 1.95) + ' 114 103)'
  );
  $('duckmeter').textContent = (-m.duck * env(m, t)).toFixed(1) + ' dB';
  meters.forEach((n, i) => {
    n.getFloatTimeDomainData(arr);
    let a = 0;
    for (let k = 0; k < arr.length; k++) a = Math.max(a, Math.abs(arr[k]));
    hold[i] = Math.max(a, hold[i] * 0.93);
    $('left right'.split(' ')[i]).style.clipPath =
      'inset(0 ' + clamp(0, 100, (-20 * Math.log10(hold[i] + 1e-8)) / 0.6) + '% 0 0)';
  });
  const peak = 20 * Math.log10(Math.max(...hold) + 1e-8);
  $('peak').textContent = (peak < -60 ? '−∞' : peak.toFixed(1)) + ' dBFS';
  requestAnimationFrame(tick);
}
$('note').onfocus = () => {
  if (!$('note').value) {
    pause();
    $('stamp').textContent = fmt(stopped);
  }
};
$('form').onsubmit = (e) => {
  e.preventDefault();
  const label = $('note').value.trim();
  if (!label) return;
  const item = { t: parseFloat($('stamp').textContent), label, mix: structuredClone(m) };
  $('note').value = '';
  addPin(item);
  $('note').blur();
};
function addPin(item) {
  notes.push(item);
  let row = el(
    'div',
    '<button type=button></button><span></span><button type=button aria-label="Remove note">×</button>'
  );
  row.className = 'note';
  row.firstChild.textContent = fmt(item.t);
  row.firstChild.onclick = () => seek(item.t);
  row.querySelector('span').textContent = item.mix.name + ' · ' + item.label;
  row.lastChild.onclick = () => {
    notes.splice(notes.indexOf(item), 1);
    row.remove();
  };
  $('notes').append(row);
  $('note').blur();
}
addEventListener('keydown', (e) => {
  if (e.ctrlKey || e.altKey || e.metaKey || $('trial').open || $('help').open || e.target === $('note')) return;
  if (e.code === 'Space' && (!e.target.matches('button:focus-visible') || e.target.id === 'play')) {
    e.preventDefault();
    $('play').click();
  }
  if (/^[1-4]$/.test(e.key)) choose(+e.key - 1);
  if (e.key.toLowerCase() === 'j') $('note').focus();
});
function save(blob, name) {
  const a = el('a', '');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
}
$('log').onclick = () =>
  save(
    new Blob(
      [
        JSON.stringify(
          {
            scene: project.title,
            timeUnit: 'seconds',
            gainOrder: names,
            selected: index,
            snapshots,
            notes,
            trials,
          },
          null,
          2
        ),
      ],
      { type: 'application/json' }
    ),
    id + '.settings.json'
  );
async function render(p, i = -1) {
  const c = new OfflineAudioContext(2, Math.round(duration * 48000), 48000);
  graph(c, p, 0, 0, c.destination, false, i);
  return await c.startRendering();
}
const encoded = async (p, i) => {
  const b = wav(await render(p, i));
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = reject;
    reader.readAsDataURL(b);
  });
};
async function exportFile(review) {
  if (!ready) return;
  const p = structuredClone(m),
    markers = notes.map(({ t, label, mix }) => ({ t, label: mix.name + ' · ' + label }));
  $('review').disabled = $('mixdown').disabled = true;
  try {
    tell('Rendering stereo…');
    if (review) {
      if (2 * names.length * duration * 192000 > 128 * 1024 ** 2)
        throw Error(
          'This stem comparison is larger than 128 MiB. Save WAV for each mix and compare those in Audio Desk.'
        );
      const mixes = [stock[0], p];
      if (JSON.stringify(p) === JSON.stringify(stock[0])) mixes[1] = stock[2];
      const files = {};
      for (let z = 0; z < 2; z++)
        for (let j = 0; j < names.length; j++) {
          tell('Printing track ' + (z * names.length + j + 1) + ' / ' + 2 * names.length + '…');
          files[z + '-' + j + '.wav'] = await encoded(mixes[z], j);
        }
      const cue = {
        ...project.brief,
        kind: project.kind,
        trim: -Math.max(4, Math.ceil(10 * Math.log10(names.length))),
        title: project.title,
        id,
        question: project.question,
        moments: [...(project.brief?.moments || []), { t: p.focus, label: names[moving] }, ...markers],
        checklist: project.checklist,
        options: mixes.map((q, i) => ({
          stems: Object.fromEntries(names.map((name, j) => [name, i + '-' + j + '.wav'])),
          label: i ? 'B · ' + q.name : 'A · Raw',
          summary:
            'Timing ' +
            (q.offset > 0 ? '+' : '') +
            q.offset +
            ' ms · Duck ' +
            q.duck +
            ' dB · Occlusion ' +
            q.wall +
            '%',
        })),
      };
      const { spec, pictures, map } = await makeCue(cue, async (k) => files[k]);
      for (const k of Object.keys(spec.options[1].tokens))
        if (spec.options[1].tokens[k] === spec.options[0].tokens[k]) delete spec.options[1].tokens[k];
      const kitTag = '<script>\n' + $('kit').textContent + '\n</' + 'script>';
      const html = specPage(spec, { pictures, kitTag });
      $('map').hidden = false;
      $('map').onclick = () =>
        save(
          new Blob([JSON.stringify({ format: 'betterartifacts.audio-map/1', cues: [map] }, null, 2)], {
            type: 'application/json',
          }),
          id + '.audio-map.json'
        );
      save(new Blob([html], { type: 'text/html' }), id + '.review.html');
      tell('Review saved · Raw vs ' + mixes[1].name + ' · ' + markers.length + ' pinned notes');
    } else {
      save(wav(await render(p)), id + '.wav');
      tell('Stereo WAV saved · 48 kHz / 16 bit');
    }
  } catch (e) {
    tell('Export failed · ' + e.message);
    console.error(e);
  } finally {
    $('review').disabled = $('mixdown').disabled = false;
  }
}
$('review').onclick = () => exportFile(true);
$('mixdown').onclick = () => exportFile(false);
async function init() {
  for (const track of project.tracks) {
    const a = track.audio;
    const buf = await ac.decodeAudioData(Uint8Array.from(atob(a), (c) => c.charCodeAt(0)).buffer);
    buffers.push(buf);
    const peaks = new Float32Array(Math.ceil(buf.length / 240));
    for (let j = 0; j < buf.numberOfChannels; j++) {
      let ch = buf.getChannelData(j);
      for (let i = 0; i < ch.length; i++)
        peaks[Math.floor(i / 240)] = Math.max(peaks[Math.floor(i / 240)], Math.abs(ch[i]));
    }
    wavePeaks.push(peaks);
  }
  const prev = JSON.parse($('session').textContent);
  if (prev) {
    snapshots = prev.snapshots;
    trials = prev.trials || [];
    prev.notes.forEach(addPin);
    stopped = prev.time;
  }
  ready = true;
  document.querySelectorAll('[data-wait]').forEach((b) => (b.disabled = false));
  $('play').disabled = false;
  choose(prev?.selected ?? project.selected ?? 0);
  tick();
}
for (const id of ['review', 'stems', 'share', 'mixdown', 'log', 'ear']) {
  const b = $(id);
  b.disabled = true;
  b.dataset.wait = '';
}
init().catch((e) => {
  tell('Decode failed · ' + e.message);
  console.error(e);
});
$('share').onclick = () => {
  const doc = JSON.stringify({ snapshots, selected: index, notes, trials, time: at() }).replace(/</g, '\\u003c');
  const tag = '<script type="application/json" id="session">',
    end = '</' + 'script>',
    start = sourceHTML.indexOf(tag) + tag.length;
  const html = sourceHTML.slice(0, start) + doc + sourceHTML.slice(sourceHTML.indexOf(end, start));
  save(new Blob([html], { type: 'text/html' }), id + '.session.html');
  tell('Session saved · Editable tracks and ' + notes.length + ' notes');
};
$('stems').onclick = async () => {
  if (!ready) return;
  if ((names.length + 1) * duration * 192000 > 256 * 1024 ** 2)
    return tell('Stem ZIP exceeds 256 MiB. Use a shorter excerpt.');
  const p = structuredClone(m),
    files = [],
    metadata = JSON.stringify({ mix: p, gainOrder: names, notes }, null, 2);
  $('stems').disabled = true;
  try {
    for (let i = -1; i < names.length; i++) {
      const b = wav(await render(p, i));
      files.push({
        name: i === -1 ? 'Master.wav' : 'Tracks/Mix__' + channelName(i, names[i]) + '.wav',
        data: new Uint8Array(await b.arrayBuffer()),
      });
    }
    files.push({ name: 'Settings.json', data: new TextEncoder().encode(metadata) });
    save(zipOf(files), id + '.stems.zip');
    tell('Saved stereo stems, master and settings');
  } catch (e) {
    tell(e.message);
  } finally {
    $('stems').disabled = false;
  }
};
let trials = [],
  trialMix,
  stopTrial,
  trialTimer;
function endTrial() {
  clearTimeout(trialTimer);
  if (stopTrial) stopTrial();
  stopTrial = null;
}
function playTrial() {
  endTrial();
  ac.resume();
  stopTrial = graph(ac, trialMix, Math.max(0, trialMix.focus - 3.15), ac.currentTime + 0.025, bus);
  $('toLeft').disabled = $('toRight').disabled = true;
  trialTimer = setTimeout(() => {
    $('toLeft').disabled = $('toRight').disabled = false;
    trialTimer = setTimeout(endTrial, 1650);
  }, Math.min(3260, trialMix.focus * 1000 + 110));
}
function newTrial() {
  trialMix = { ...structuredClone(m), reverse: Math.random() < 0.5 };
  $('trialMix').textContent = m.name + ' / stereo';
  $('brief').textContent = 'Listen for the moving source. The route changes at random.';
  $('nextTrial').hidden = true;
  $('score').textContent = 'Full mix · Headphones recommended';
  $('again').disabled = false;
  playTrial();
}
function answer(left) {
  if (!stopTrial && $('nextTrial').hidden === false) return;
  const correct = left === trialMix.reverse;
  endTrial();
  trials.push({ mix: trialMix, chosen: left ? 'left' : 'right', correct });
  const set = trials.filter((t) => t.mix.name === m.name);
  $('score').textContent =
    set.filter((t) => t.correct).length + ' / ' + set.length + ' correct on ' + m.name + ' including edits';
  $('brief').textContent =
    (correct ? 'Correct. ' : 'The other way. ') +
    (trialMix.reverse ? 'The source moved from right to left.' : 'The source moved from left to right.');
  $('toLeft').disabled = $('toRight').disabled = $('again').disabled = true;
  $('nextTrial').hidden = false;
  $('nextTrial').focus();
}
$('ear').onclick = () => {
  if (!ready) return;
  pause();
  $('trial').showModal();
  newTrial();
};
$('toLeft').onclick = () => answer(true);
$('toRight').onclick = () => answer(false);
$('trial').onclose = endTrial;
$('done').onclick = () => $('trial').close();
$('again').onclick = playTrial;
$('nextTrial').onclick = newTrial;
addEventListener('desk-pause', () => {
  pause();
  endTrial();
  $('trial').close();
});
addEventListener('pagehide', () => ac.close());
