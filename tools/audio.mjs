#!/usr/bin/env node
import { existsSync, readFileSync, realpathSync, mkdirSync, writeFileSync, statSync } from 'node:fs';
import { join, dirname, relative, resolve, isAbsolute, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { makeCue, cueReport, cueCsv, retakes } from '../maker/audio.js';
import { specToHtml } from './review.mjs';
import { feedbackDoc, splitSession } from './rounds.mjs';
import { mixPage } from '../maker/mix-model.js';
import { generatorTag } from './version.mjs';
import { brandPage } from './brand.mjs';
import { bundle } from './maker.mjs';
import { sessionHtml } from './session.mjs';
import { check } from './check.mjs';
import { ran } from './say.mjs';
import { vault } from '../examples/vault-09/mix.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const read = f => readFileSync(f, 'utf8');
const json = f => JSON.parse(read(f).replace(/^\uFEFF/, ''));
const usage = `betterartifacts audio desk [audio.html]                  offline drag-and-drop review builder
betterartifacts audio vault [vault.html]                playable Vault 09 mixer example
betterartifacts audio build cues.json --out folder        one cue or a session, plus a private lookup file
betterartifacts audio notes audio-map.json feedback... [--out notes.csv] [--json] [--retakes]
betterartifacts audio wwise --help                        optional local Wwise Authoring bridge
See docs/connect/audio.md for mix, film, game and dialogue recipes.`;

const safeScript = s => s.replace(/<\/script/gi, '<\\/script').replace(/<!--/g, '<\\!--');
const kit = () => safeScript(read(join(root, 'kit/review-kit.js')));
function shell() {
  const script = `if (window.AudioContext && window.OfflineAudioContext) {
    ${bundle('maker/mixer.js')}
  } else {
    ${bundle('maker/mix-fallback.js')}
  }`;
  return generatorTag(brandPage(read(join(root, 'maker/mixer.html'))).replace('/*BUNDLE*/', () => safeScript(script)));
}

export function vaultHtml() {
  const folder = join(root, 'examples/vault-09');
  const project = structuredClone(vault);
  for (const track of project.tracks) {
    const wav = readFileSync(join(folder, 'sounds', track.file));
    // The five example recordings are 48 kHz stereo PCM16 with 44-byte headers.
    if (wav.readUInt32LE(24) !== 48000 || wav.readUInt16LE(32) !== 4 || wav.toString('ascii', 36, 40) !== 'data')
      throw Error('Expected a 48 kHz stereo WAV for ' + track.file);
    track.duration = (wav.length - 44) / 192000;
    track.audio = wav.toString('base64');
  }
  return mixPage(shell().replace('<title>Audio Desk · BetterArtifacts', '<title>Vault 09'), project, kit());
}

export function deskHtml() {
  return generatorTag(brandPage(read(join(root, 'maker/audio.html'))).replace('<!-- scripts -->', () =>
    '<script type="text/plain" id="kit">' + kit() + '</script>' +
    '<script type="application/json" id="mixer-shell">' + JSON.stringify(shell()).replace(/</g, '\\u003c') +
    '</script><script>' + safeScript(bundle('maker/audio-desk.js')) + '</script>'));
}
export async function buildAudio(file) {
  const dir = dirname(realpathSync(file)), project = json(file), pages = [], cues = project.cues ?? [project];
  if (!Array.isArray(cues) || !cues.length) throw Error('No cues in this project.');
  let total = 0;
  const load = (name, type) => {
    const path = realpathSync(resolve(dir, name)), rel = relative(dir, path);
    if (isAbsolute(name) || isAbsolute(rel) || rel.startsWith('..' + sep)) throw Error('Keep the media beside the cue list or in a subfolder.');
    const st = statSync(path);
    if (!st.isFile() || (total += st.size) > 128 * 1024 * 1024) throw Error('Use local files and keep each session below 128 MiB. Split long reels into cues.');
    return 'data:' + type + ';base64,' + readFileSync(path).toString('base64');
  };
  const map = { format: 'betterartifacts.audio-map/1', cues: [] };
  for (const cue of cues) {
    const item = await makeCue(cue, load);
    if (map.cues.some(c => c.review === item.map.review)) throw Error('Each cue needs a unique id.');
    const html = specToHtml(item.spec, 'inline', item.pictures);
    const report = check(html);
    if (report.errors.length) throw Error(report.errors.join('\n'));
    for (const warning of report.warns) console.warn(warning);
    pages.push({ html });
    map.cues.push(item.map);
  }
  return { map, html: pages.length === 1 ? pages[0].html : sessionHtml(pages, { title: project.title || 'Listening session' }) };
}
const write = (file, data) => writeFileSync(file, data, { flag: 'wx' });
async function main([cmd, ...args]) {
  if (cmd === 'wwise') {
    const p = spawnSync(process.env.PYTHON || (process.platform === 'win32' ? 'python' : 'python3'),
      [join(root, 'connect/apps/wwise_review.py'), ...args], { stdio: 'inherit' });
    if (p.error) throw p.error;
    process.exitCode = p.status ?? 1;
    return;
  }
  if (!cmd || cmd === '--help' || args.includes('--help')) return console.log(usage);
  const i = args.indexOf('--out'), out = i < 0 ? null : args.splice(i, 2)[1];
  if (i >= 0 && !out) throw Error('--out needs a destination');
  if (cmd === 'desk' || cmd === 'vault') {
    if (args.length > 1) throw Error(usage);
    const dest = out || args[0] || (cmd === 'vault' ? 'vault.html' : 'audio.html');
    write(dest, cmd === 'vault' ? vaultHtml() : deskHtml());
    console.log(resolve(dest));
  } else if (cmd === 'build' && args.length === 1 && out) {
    if (existsSync(join(out, 'index.html')) || existsSync(join(out, 'audio-map.json'))) throw Error('Use a new output folder to preserve the previous round.');
    const { html, map } = await buildAudio(args[0]);
    mkdirSync(out, { recursive: true });
    write(join(out, 'audio-map.json'), JSON.stringify(map, null, 2) + '\n');
    write(join(out, 'index.html'), html);
    console.log('Share only ' + resolve(out, 'index.html') + '. Keep audio-map.json with the designer.');
  } else if (cmd === 'notes') {
    const filter = args.indexOf('--retakes');
    if (filter >= 0) args.splice(filter, 1);
    const j = args.indexOf('--json');
    if (j >= 0) args.splice(j, 1);
    if (args.length < 2) throw Error(usage);
    const map = json(args.shift());
    const docs = args.flatMap(f => {
      const d = feedbackDoc(json(f));
      if (d.pages) return splitSession(d).map(p => p.doc);
      if (!d.options || Array.isArray(d.options)) throw Error('Expected feedback in ' + f);
      return [d];
    });
    const all = cueReport(map.cues, docs), rows = filter < 0 ? all : retakes(all);
    const result = j < 0 ? cueCsv(rows) : JSON.stringify(rows, null, 2) + '\n';
    if (out) write(out, result); else process.stdout.write(result);
  } else throw Error(usage);
}
if (ran(import.meta.url)) main(process.argv.slice(2)).catch(e => { console.error(e.message); process.exitCode = 1; });
