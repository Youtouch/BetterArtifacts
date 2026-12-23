import { mixPage, trackLabels } from './mix-model.js';
import { makeCue, profiles, cueReport, cueCsv, mediaType, retakes } from './audio.js';
import { specPage, feedbackDoc, splitSession } from '../tools/rounds.mjs';
import { slug } from './page.js';

const el = (id) => document.getElementById(id);
const files = new Map(),
  limit = 128 * 1024 * 1024;
const size = () => [...files.values()].reduce((n, f) => n + f.size, 0);
const picture = () => el('picture').files[0];
let revision = 0;
const measurements = new WeakMap();
function status(text, error = false) {
  el('status').classList.toggle('bad', error);
  el('status').textContent = text;
}
function invalidate() {
  revision++;
  for (const id of ['moving', 'effect']) {
    const sel = el(id),
      prev = sel.value;
    sel.replaceChildren(...Array.from(files.keys(), (name) => new Option(name, name)));
    if (files.has(prev)) sel.value = prev;
    if (id === 'effect' && files.size > 1 && sel.value === el('moving').value)
      sel.selectedIndex = el('moving').selectedIndex === 0 ? 1 : 0;
  }
  for (const id of ['save', 'map', 'project']) {
    const a = el(id);
    if (a.href) URL.revokeObjectURL(a.href);
    a.hidden = true;
    a.removeAttribute('href');
  }
  el('count').textContent = files.size + ' files · ' + (size() / 1048576).toFixed(1) + ' MiB';
  el('rule').textContent = el('stems').checked
    ? 'Name files Mix A__Voice.wav, Mix A__FX.wav, Mix B__Voice.wav, Mix B__FX.wav, etc. Use the same stem names in each mix.'
    : 'Add 2–9 files to compare takes, or open the spatial mixer to layer 1–12 tracks.';
  status('');
}
el('kind').onchange = () => {
  el('question').value = profiles[el('kind').value][0];
  invalidate();
};
el('kind').onchange();
document.querySelector('.grid').addEventListener('input', invalidate);
el('choose').onclick = () => el('files').click();
el('files').onchange = () => {
  add(el('files').files);
  el('files').value = '';
};
for (const type of ['dragover', 'dragleave', 'drop'])
  el('drop').addEventListener(type, (e) => {
    e.preventDefault();
    el('drop').classList.toggle('over', type === 'dragover');
    if (type === 'drop') add(e.dataTransfer.files);
  });

const audio = window.OfflineAudioContext && new OfflineAudioContext(1, 1, 48000);
if (!audio || !window.AudioContext) {
  el('mix').disabled = true;
  el('mix-status').textContent = 'Mixing needs Web Audio. Open Audio Desk in a browser with Web Audio enabled. You can still build a standard listening review here.';
}
let decoding = Promise.resolve();
async function inspect(f, canvas, info) {
  if (!canvas.isConnected) return;
  if (!audio) {
    info.textContent = 'Waveform unavailable in this browser.';
    return;
  }
  try {
    const b = await audio.decodeAudioData(await f.arrayBuffer());
    const g = canvas.getContext('2d'),
      channels = Array.from({ length: b.numberOfChannels }, (_, i) => b.getChannelData(i));
    g.fillStyle = '#92eccd';
    let peak = 0, peakSample = 0,
      first = b.length,
      last = -1;
    for (let x = 0; x < canvas.width; x++) {
      let p = 0;
      for (
        let i = Math.floor((x * b.length) / canvas.width);
        i < Math.floor(((x + 1) * b.length) / canvas.width);
        i++
      ) {
        for (const ch of channels) {
          const a = Math.abs(ch[i]);
          if (a > peak && a > p) peakSample = i;
          p = Math.max(p, a);
          if (a > 0.001) {
            first = Math.min(first, i);
            last = i;
          }
        }
      }
      peak = Math.max(peak, p);
      g.fillRect(x, 40 - p * 39, 1, 1 + p * 78);
    }
    measurements.set(f, {duration:b.duration, peakAt:peakSample/b.sampleRate});
    const ms = (n) => Math.round((1000 * n) / b.sampleRate);
    info.textContent =
      b.duration.toFixed(2) +
      ' s · ' +
      channels.length +
      ' ch · ' +
      (last < 0
        ? 'Below −60 dBFS'
        : (20 * Math.log10(peak)).toFixed(1) +
          ' dBFS sample peak · ' +
          ms(first) +
          ' ms lead · ' +
          ms(b.length - last - 1) +
          ' ms tail' +
          (peak >= 1 ? ' · Check clipping' : ''));
  } catch {
    info.textContent = 'Cannot decode this file here. Try PCM WAV.';
  }
}
function add(list) {
  invalidate();
  const errors = [];
  for (const f of list) {
    try {
      mediaType(f.name);
      if (files.has(f.name)) throw Error('Duplicate file name.');
      if (!f.size || f.size + size() > limit) throw Error('Empty file or session over 128 MiB.');
      files.set(f.name, f);
      const row = document.createElement('div');
      row.className = 'track';
      row.innerHTML = '<b></b><button>×</button><canvas width="1024" height="80"></canvas><small>Reading…</small>';
      row.firstChild.textContent = f.name;
      const remove = row.querySelector('button');
      remove.setAttribute('aria-label', 'Remove ' + f.name);
      remove.onclick = () => {
        files.delete(f.name);
        row.remove();
        invalidate();
      };
      el('tracks').append(row);
      decoding = decoding.then(() => inspect(f, row.querySelector('canvas'), row.lastChild));
    } catch (e) {
      errors.push(f.name + ' — ' + e.message);
    }
  }
  invalidate();
  if (errors.length) status(errors.join(' '), true);
}
function takes() {
  const list = new Map();
  for (const name of files.keys()) {
    const base = name.replace(/\.[^.]+$/, '');
    if (!el('stems').checked) {
      list.set(name, { label: base, file: name });
      continue;
    }
    const [mix, track, ...more] = base.split('__');
    if (!mix || !track || more.length) throw Error('Use Mix__Stem.ext for ' + name);
    if (!list.has(mix)) list.set(mix, { label: mix, stems: Object.create(null) });
    const { stems } = list.get(mix);
    if (stems[track]) throw Error('Duplicate stem ' + track);
    stems[track] = name;
  }
  return [...list.values()];
}
const data = (name, mime) =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(Error('Cannot read ' + name));
    reader.readAsDataURL((files.get(name) || picture()).slice(0, undefined, mime));
  });
function download(a, text, mime, name) {
  a.href = URL.createObjectURL(new Blob([text], { type: mime }));
  a.download = name;
  a.hidden = false;
}
el('build').onclick = async () => {
  invalidate();
  const current = revision;
  el('build').disabled = true;
  try {
    const title = el('title').value.trim();
    if (!title) throw Error('Name the session first.');
    if (size() + (picture()?.size || 0) > limit)
      throw Error('Shorten the reference video or split the review into cues.');
    const moments = readMoments();
    status('Packing the recordings…');
    const cue = {
      title,
      id: slug(title) || 'audio-' + Date.now(),
      question: el('question').value.trim(),
      kind: el('kind').value,
      fps: +el('fps').value,
      start: el('start').value,
      bpm: +el('bpm').value || undefined,
      beats: +el('beats').value,
      picture: picture()?.name,
      options: takes(),
      blind: el('blind').checked,
      moments,
    };
    const { spec, pictures, map } = await makeCue(cue, data);
    if (revision !== current) return;
    const kitTag = '<script>\n' + el('kit').textContent + '\n</script>';
    const html = specPage(spec, { pictures, kitTag });
    download(el('save'), html, 'text/html', spec.review + '.html');
    download(
      el('map'),
      JSON.stringify({ format: 'betterartifacts.audio-map/1', cues: [map] }, null, 2),
      'application/json',
      spec.review + '.audio-map.json'
    );
    download(el('project'), JSON.stringify(cue, null, 2), 'application/json', spec.review + '.project.json');
    status('Share only the HTML. Keep the map for feedback and the project beside the recordings.');
  } catch (e) {
    status(e.message, true);
  } finally {
    el('build').disabled = false;
  }
};
el('csv').onclick = async () => {
  try {
    const lookup = el('lookup').files[0],
      answers = el('feedback').files;
    if (!lookup || !answers.length) throw Error('Select both the cue map and the returned feedback.');
    const map = JSON.parse(await lookup.text()),
      docs = [];
    for (const f of answers) {
      const d = feedbackDoc(JSON.parse(await f.text()));
      if (d.pages) docs.push(...splitSession(d).map((p) => p.doc));
      else docs.push(d);
    }
    const all = cueReport(map.cues, docs),
      rows = el('retakes').checked ? retakes(all) : all;
    if (!rows.length) throw Error('No matching notes or decisions in these files.');
    const a = document.createElement('a');
    download(a, '\uFEFF' + cueCsv(rows), 'text/csv;charset=utf-8', 'cue-sheet.csv');
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 30000);
    el('result').textContent = rows.length + ' rows exported.';
  } catch (e) {
    el('result').textContent = e.message;
  }
};
function readMoments() {
  return el('moments')
    .value.split(/\r?\n/)
    .filter((s) => s.trim())
    .map((s) => {
      const [time, ...words] = s.trim().split(/\s+/);
      return { t: Number(time), label: words.join(' ') };
    });
}

// Keep the desk (including the selected files) available behind the session.
const studio = el('studio'),
  frame = studio.querySelector('iframe');
let mixedRevision = -1;
el('return-desk').onclick = () => studio.close();
studio.onclose = () => {
  frame.contentWindow.dispatchEvent(new Event('desk-pause'));
};
el('mix').onclick = async () => {
  if (mixedRevision === revision) {
    studio.showModal();
    return;
  }
  const current = revision,
    list = [...files.keys()],
    message = el('mix-status');
  el('mix').disabled = true;
  try {
    const labels = trackLabels(list);
    const moving = list.indexOf(el('moving').value),
      effect = list.indexOf(el('effect').value);
    if (list.length > 1 && moving === effect) throw Error('Choose different tracks for movement and timing.');
    message.textContent = 'Preparing tracks…';
    await decoding;
    if (current !== revision) throw Error('Recordings or brief changed. Reopen the mixer.');
    const tracks = [];
    for (const [i, name] of list.entries()) {
      const {duration, peakAt} = measurements.get(files.get(name)) || {};
      if (!duration) throw Error('Cannot decode ' + name + '. Try PCM WAV.');
      if (duration > 180) throw Error('Use clips up to three minutes in the spatial mixer.');
      const audio = (await data(name, mediaType(name))).split(',')[1];
      tracks.push({ name: labels[i], start: 0, duration, peakAt, audio, mime: mediaType(name) });
    }
    if (current !== revision) throw Error('Recordings or brief changed. Reopen the mixer.');
    const project = {
      title: el('title').value.trim() || 'Studio mix',
      kind: el('kind').value,
      question: el('question').value.trim(),
      moving,
      effect,
      tracks,
      selected: 2,
      brief: {
        fps: +el('fps').value,
        start: el('start').value,
        bpm: +el('bpm').value || undefined,
        beats: +el('beats').value,
        blind: el('blind').checked,
        moments: readMoments(),
      },
    };
    frame.srcdoc = mixPage(JSON.parse(el('mixer-shell').textContent), project, el('kit').textContent);
    mixedRevision = current;
    studio.showModal();
    message.textContent = '';
  } catch (e) {
    message.textContent = e.message;
  } finally {
    el('mix').disabled = false;
  }
};
