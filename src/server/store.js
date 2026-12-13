// File-system store for a BetterArtifacts game folder.
// Everything an agent or the Studio needs lives in plain JSON files, so any tool can take part.
//
//   <game>/ba.tuning.json             committed knob values
//   <game>/.ba/registry.json          knobs declared by the running game
//   <game>/.ba/proposals/<id>.json    variant proposals
//   <game>/.ba/feedback/<id>.json     human verdicts

import fs from 'node:fs';
import path from 'node:path';

export const MEDIA_TYPES = new Set(['image', 'audio', 'video']);
export const KNOB_TYPES = new Set(['number', 'color', 'bool', 'choice', 'text', ...MEDIA_TYPES]);
export const MODES = new Set(['swap', 'grid', 'gallery']);

export function paths(root) {
  const ba = path.join(root, '.ba');
  return {
    root,
    ba,
    tuning: path.join(root, 'ba.tuning.json'),
    registry: path.join(ba, 'registry.json'),
    proposals: path.join(ba, 'proposals'),
    feedback: path.join(ba, 'feedback'),
  };
}

export function readJSON(file, fallback) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (err) {
    if (err.code === 'ENOENT') return fallback;
    throw new Error(`${path.basename(file)}: ${err.message}`);
  }
}

export function writeJSON(file, data) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2) + '\n');
  fs.renameSync(tmp, file);
}

function listDir(dir) {
  try {
    return fs.readdirSync(dir).filter((f) => f.endsWith('.json')).sort();
  } catch (err) {
    if (err.code === 'ENOENT') return [];
    throw err;
  }
}

export class Store {
  constructor(root) {
    this.root = path.resolve(root);
    this.p = paths(this.root);
  }

  // ---- tuning -------------------------------------------------------------
  tuning() {
    return readJSON(this.p.tuning, {});
  }
  saveTuning(values) {
    const clean = {};
    for (const k of Object.keys(values).sort()) clean[k] = values[k];
    writeJSON(this.p.tuning, clean);
    return clean;
  }
  mergeTuning(patch) {
    return this.saveTuning({ ...this.tuning(), ...patch });
  }

  // ---- registry -----------------------------------------------------------
  registry() {
    return readJSON(this.p.registry, { knobs: {} });
  }
  saveRegistry(knobs) {
    const sorted = {};
    for (const id of Object.keys(knobs).sort()) sorted[id] = knobs[id];
    const reg = { updatedAt: new Date().toISOString(), knobs: sorted };
    writeJSON(this.p.registry, reg);
    return reg;
  }

  // ---- proposals ----------------------------------------------------------
  proposals() {
    return listDir(this.p.proposals).map((f) => readJSON(path.join(this.p.proposals, f)));
  }
  proposal(id) {
    return readJSON(path.join(this.p.proposals, `${id}.json`), null);
  }
  saveProposal(proposal) {
    writeJSON(path.join(this.p.proposals, `${proposal.id}.json`), proposal);
    return proposal;
  }
  removeProposal(id) {
    fs.rmSync(path.join(this.p.proposals, `${id}.json`), { force: true });
  }

  // ---- feedback -----------------------------------------------------------
  feedbackList() {
    return listDir(this.p.feedback)
      .map((f) => readJSON(path.join(this.p.feedback, f)))
      .sort((a, b) => String(a.at).localeCompare(String(b.at)));
  }
  feedback(id) {
    return readJSON(path.join(this.p.feedback, `${id}.json`), null);
  }
  saveFeedback(fb) {
    writeJSON(path.join(this.p.feedback, `${fb.id}.json`), fb);
    return fb;
  }
  unconsumed() {
    return this.feedbackList().filter((f) => !f.consumed);
  }
  markConsumed(ids) {
    for (const id of ids) {
      const fb = this.feedback(id);
      if (fb && !fb.consumed) this.saveFeedback({ ...fb, consumed: true });
    }
  }

  // ---- helpers ------------------------------------------------------------
  resolveAsset(ref) {
    if (typeof ref !== 'string') return null;
    if (/^(https?:|data:|blob:)/.test(ref)) return ref;
    const file = path.resolve(this.root, ref.replace(/^\/+/, ''));
    if (file !== this.root && !file.startsWith(this.root + path.sep)) return null;
    return file;
  }

  state() {
    return {
      root: this.root,
      tuning: this.tuning(),
      registry: this.registry(),
      proposals: this.proposals(),
      feedback: this.feedbackList(),
    };
  }
}
