// Proposal validation, feedback digests and applying a verdict to tuning.
// Messages are short on purpose: agents read them, and every word costs tokens.

import fs from 'node:fs';
import { MEDIA_TYPES, MODES } from './store.js';

const ID_RE = /^[a-z0-9][a-z0-9-]{0,63}$/;
const VARIANT_RE = /^[A-Za-z0-9_-]{1,16}$/;

function closest(id, ids) {
  let best = null;
  let bestScore = Infinity;
  for (const cand of ids) {
    const d = editDistance(id, cand);
    if (d < bestScore) {
      bestScore = d;
      best = cand;
    }
  }
  return bestScore <= Math.max(3, id.length / 3) ? best : null;
}

function editDistance(a, b) {
  const dp = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let prev = dp[0];
    dp[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const tmp = dp[j];
      dp[j] = Math.min(dp[j] + 1, dp[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = tmp;
    }
  }
  return dp[b.length];
}

function checkValue(id, value, knob, store, errors, warnings, where) {
  const t = knob.type;
  if (t === 'number') {
    if (typeof value !== 'number' || !Number.isFinite(value)) return errors.push(`${where} ${id}: expected number`);
    if (knob.min != null && value < knob.min) warnings.push(`${where} ${id}=${value} below min ${knob.min}`);
    if (knob.max != null && value > knob.max) warnings.push(`${where} ${id}=${value} above max ${knob.max}`);
  } else if (t === 'bool') {
    if (typeof value !== 'boolean') errors.push(`${where} ${id}: expected true/false`);
  } else if (t === 'color') {
    if (typeof value !== 'string' || !/^#([0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(value))
      errors.push(`${where} ${id}: expected #rrggbb`);
  } else if (t === 'choice') {
    if (Array.isArray(knob.options) && !knob.options.includes(value))
      errors.push(`${where} ${id}: "${value}" not in [${knob.options.join(', ')}]`);
  } else if (MEDIA_TYPES.has(t)) {
    if (typeof value !== 'string') return errors.push(`${where} ${id}: expected a file path or URL`);
    const file = store.resolveAsset(value);
    if (!file) errors.push(`${where} ${id}: path escapes the game folder`);
    else if (!/^(https?:|data:|blob:)/.test(file) && !fs.existsSync(file)) errors.push(`${where} ${id}: missing file ${value}`);
  }
}

/**
 * Validate and normalize a proposal against the knob registry.
 * Returns { proposal, errors: string[], warnings: string[] }.
 */
export function validateProposal(input, store) {
  const errors = [];
  const warnings = [];
  const knobs = store.registry().knobs || {};
  const knownIds = Object.keys(knobs);
  const p = typeof input === 'object' && input ? { ...input } : {};

  if (!ID_RE.test(p.id || '')) errors.push('id: lowercase letters, digits and dashes, e.g. "jump-feel"');
  if (!Array.isArray(p.variants) || p.variants.length < 2) errors.push('variants: need at least 2');
  else if (p.variants.length > 8) errors.push('variants: 8 at most (2 to 4 is best)');
  if (p.mode != null && !MODES.has(p.mode)) errors.push(`mode: one of ${[...MODES].join(', ')}`);

  const seen = new Set();
  const variants = (Array.isArray(p.variants) ? p.variants : []).map((v, i) => {
    const out = { ...v, set: v && typeof v.set === 'object' && v.set ? { ...v.set } : {} };
    if (!VARIANT_RE.test(out.id || '')) {
      out.id = String.fromCharCode(65 + i);
    }
    if (seen.has(out.id)) errors.push(`variant ${out.id}: duplicate id`);
    seen.add(out.id);
    for (const [id, value] of Object.entries(out.set)) {
      const knob = knobs[id];
      if (!knob) {
        if (knownIds.length) {
          const hint = closest(id, knownIds);
          errors.push(`variant ${out.id}: unknown knob ${id}${hint ? ` (did you mean ${hint}?)` : ''}`);
        }
        continue;
      }
      checkValue(id, value, knob, store, errors, warnings, `variant ${out.id}`);
    }
    return out;
  });
  if (!knownIds.length) warnings.push('no registry yet: run the game once with `ba dev` so knob ids can be checked');

  const keys = new Set(variants.flatMap((v) => Object.keys(v.set)));
  const allMedia = keys.size > 0 && [...keys].every((k) => MEDIA_TYPES.has(knobs[k]?.type));
  const proposal = {
    id: p.id,
    title: p.title || p.id,
    question: p.question || 'Which one works best?',
    mode: p.mode || (allMedia ? 'gallery' : 'swap'),
    blind: Boolean(p.blind),
    variants,
    createdAt: p.createdAt || new Date().toISOString(),
    by: p.by || 'agent',
  };
  if (p.note) proposal.note = p.note;
  return { proposal, errors, warnings };
}

function fmt(v) {
  if (typeof v === 'string') return /\s/.test(v) ? JSON.stringify(v) : v;
  return String(v);
}

function fmtSet(set) {
  return Object.entries(set || {})
    .map(([k, v]) => `${k}=${fmt(v)}`)
    .join(' ');
}

/** One compact line per verdict. */
export function digest(fb) {
  const parts = [];
  if (fb.kind === 'session') {
    parts.push(`${fb.id}: sandbox`);
    const t = fmtSet(fb.tweaks?._);
    parts.push(t ? `tweaks ${t}` : 'no tweaks');
    if (fb.note) parts.push(JSON.stringify(fb.note));
    return parts.join(' | ');
  }
  parts.push(`${fb.proposal}: ${fb.pick ? `pick ${fb.pick}` : 'no pick'}`);
  const ratings = Object.entries(fb.ratings || {}).sort((a, b) => b[1] - a[1]);
  if (ratings.length) parts.push(ratings.map(([v, r]) => `${v}${r}`).join(' '));
  for (const [v, set] of Object.entries(fb.tweaks || {})) {
    const t = fmtSet(set);
    if (t) parts.push(`tweak ${v} ${t}`);
  }
  for (const [v, note] of Object.entries(fb.notes || {})) {
    if (note && note.trim()) parts.push(`${v} ${JSON.stringify(note.trim())}`);
  }
  for (const [v, c] of Object.entries(fb.counters || {})) {
    const t = Object.entries(c).map(([k, n]) => `${k}:${n}`).join(' ');
    if (t) parts.push(`${v} played ${t}`);
  }
  if (fb.note && fb.note.trim()) parts.push(JSON.stringify(fb.note.trim()));
  if (fb.appliedAt) parts.push('applied');
  return parts.join(' | ');
}

/**
 * Merge a verdict into ba.tuning.json: picked variant's overrides, then the user's tweaks on it.
 * Returns { changed: {id: value}, tuning }.
 */
export function applyFeedback(store, id, variantId) {
  const fb = store.feedback(id);
  if (!fb) throw new Error(`no feedback "${id}"`);
  let patch = {};
  if (fb.kind === 'session') {
    patch = { ...(fb.tweaks?._ || {}) };
  } else {
    const proposal = store.proposal(fb.proposal);
    if (!proposal) throw new Error(`proposal "${fb.proposal}" is gone`);
    const pick = variantId || fb.pick;
    if (!pick) throw new Error(`no pick in "${id}"; pass --variant`);
    const variant = proposal.variants.find((v) => v.id === pick);
    if (!variant) throw new Error(`variant "${pick}" not in ${fb.proposal}`);
    patch = { ...variant.set, ...(fb.tweaks?.[pick] || {}) };
  }
  const before = store.tuning();
  const changed = {};
  for (const [k, v] of Object.entries(patch)) if (before[k] !== v) changed[k] = v;
  const tuning = store.mergeTuning(patch);
  store.saveFeedback({ ...fb, consumed: true, appliedAt: new Date().toISOString() });
  return { changed, tuning };
}
