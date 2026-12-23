// The text people copy from a review page ("Copy my feedback as text"), read back as the feedback it says, so an answer
// pasted from a chat counts like the file. The drawings themselves are only in the file; the notes, the pick and the stars are here.
const KINDS = { pin: 'pin', stroke: 'pen', loop: 'loop', circle: 'circle', 'cross out': 'cross', arrow: 'arrow', 'note on the stretch': 'span', box: 'box', text: 'text' };
const quoted = (s) => { const m = /^"([\s\S]*)"$/.exec(s.trim()); return m ? m[1] : s.trim(); };
const kindOf = (s) => Object.entries(KINDS).find(([w]) => s.startsWith(w))?.[1] || 'pin';
/** Every piece of feedback in a text someone pasted: a list of feedback documents, empty when there is none. */
export function readSaid(text, now = new Date().toISOString()) {
  const lines = String(text || '').replace(/[\u201c\u201d]/g, '"').replace(/\u00a0/g, ' ').split(/\r?\n/).map((l) => l.replace(/^(?:\s*>)+ ?/, '')); // chats quote with > and curl the quotes
  const docs = []; let d = null, on = null;
  const option = (id, label = '') => { const o = (d.options[id] ||= { label }); if (label) o.label = label; return o; };
  for (const l of lines) {
    let m;
    if ((m = /REVIEW ([\w.-]+) r(\d+): (.*)$/.exec(l))) {
      if (/ \(\d+ reviewers: /.test(m[3])) { d = on = null; continue; } // several people's feedback, put together already
      const who = / \(from ([^()]*(?:\([^()]*\))?[^()]*)\)\s*$/.exec(m[3]);
      docs.push(d = { review: m[1], round: +m[2], title: who ? m[3].slice(0, who.index) : m[3].trim(), reviewer: who?.[1].trim() || '', sentAt: now, updatedAt: now, pick: null, options: {}, digest: '', fromText: true }); on = null;
      d.digest = l.slice(m.index); continue;
    }
    if (!d) continue;
    d.digest += `\n${l}`;
    if ((m = /^PICK (?:none|(\S+) "(.*?)")(?: \| stars ([^|]*)\/5)?/.exec(l))) {
      if (m[1]) { d.pick = m[1]; option(m[1], m[2]); }
      for (const [, id, n] of (m[3] || '').matchAll(/(\S+)=(\d+(?:\.\d+)?)/g)) option(id).rating = +n;
    } else if (/^APPROVED: /.test(l)) d.approval = 'approved'; else if (/^APPROVED WITH CHANGES: /.test(l)) d.approval = 'approved-with-changes'; else if (/^CHANGES REQUIRED: /.test(l)) d.approval = 'changes-required';
    else if ((m = /^OVERALL (".*)$/.exec(l))) d.overall = quoted(m[1]);
    else if ((m = /^SET (\d+) (changed )?pictures/.exec(l))) { d.set = { ask: m[2] ? 'changes' : 'choose', total: +m[1], items: [] }; if (/, 0 not decided/.test(l)) d.allSaid = true; }
    else if ((m = /^ {1,3}(KEPT|KEEP|MAYBE|ACCEPTED|REJECTED) (.*)$/.exec(l)) && d.set) { const v = { KEPT: 'keep', KEEP: 'keep', MAYBE: 'maybe', ACCEPTED: 'accept', REJECTED: 'reject' }[m[1]]; for (const f of m[2].split(', ')) d.set.items.push({ id: f, file: f, verdict: v }); }
    else if ((m = /^\s*note on (.+?): (".*")\s*$/.exec(l))) { d.set ||= { ask: '', total: 0, items: [] }; const it = d.set.items.find((x) => x.file === m[1]); if (it) it.note = quoted(m[2]); else d.set.items.push({ id: m[1], file: m[1], note: quoted(m[2]) }); }
    else if ((m = /^\[([\w.-]+)\] "(.*?)"(?: \(my version, from (\S+)\))?/.exec(l))) { on = option(m[1], m[2]); if (m[3]) on.from = m[3]; }
    else if (on && (m = /^\s*note: (".*")\s*$/.exec(l))) on.note = quoted(m[1]);
    else if (on && (m = /^\s*(\d+)\. (like|dislike|change|idea) (.*)$/.exec(l))) {
      let rest = m[3]; const mark = { n: +m[1], meaning: m[2], kind: kindOf(rest) }, tail = / \[on (?!the )([^\]]+)\]/.exec(rest), px = /, at (-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?) px/.exec(rest), at = / \((0?\.?\d*),(0?\.?\d*)\)/.exec(rest), pri = / \(priority (\w+)\)/.exec(rest);
      const said = /"(.*)"(?= @| \[| \(priority|\s*$)/.exec(rest); if (said) { mark.label = said[1]; rest = rest.slice(0, said.index) + rest.slice(said.index + said[0].length); }
      const t = / @(\d+(?:\.\d+)?)(?:-(\d+(?:\.\d+)?))?s/.exec(rest); if (t) { if (t[2]) mark.span = [+t[1], +t[2]]; else mark.t = +t[1]; }
      if (px) mark.px = [+px[1], +px[2]]; else if (at) mark.at = [+at[1], +at[2]];
      if (tail) mark.screen = tail[1]; if (pri) mark.priority = pri[1];
      (on.marks ||= []).push(mark);
    } else if (l.trim() && !/^\s*[A-Z]{2,}|^Q: |^ {2}/.test(l)) { d.digest = d.digest.slice(0, -(l.length + 1)); on = null; d = null; } // the rest of their message
  }
  return docs;
}
/** A text's feedback, with what only the page knows: which picture a file name is, and where on it a pixel sits. */
export function fitSaid(doc, spec) {
  if (!doc.fromText) return doc;
  const items = Array.isArray(spec.set) ? spec.set : spec.set?.items || [], of = (name) => items.find((x) => x.file === name || x.id === name);
  for (const [id, f] of Object.entries(doc.options)) for (const m of f.marks || []) {
    const it = m.screen && of(m.screen), size = it && (it.sizes?.[id] || it.size); if (it) m.screen = it.id;
    if (m.px && size) m.at = [m.px[0] / size[0], m.px[1] / size[1]].map((v) => Math.round(Math.min(1, Math.max(0, v)) * 1e3) / 1e3);
  }
  if (doc.set) {
    doc.set.ask ||= spec.set?.ask || 'choose'; doc.set.total ||= items.length;
    for (const x of doc.set.items) { const it = of(x.file); if (it) x.id = it.id; }
  }
  if (doc.allSaid && doc.set.ask === 'choose') for (const it of items) if (!doc.set.items.some((x) => x.id === it.id && x.verdict)) { const has = doc.set.items.find((x) => x.id === it.id); if (has) has.verdict = 'no'; else doc.set.items.push({ id: it.id, file: it.file, verdict: 'no' }); } // the text lists the kept ones; with none left open, the others are a no
  delete doc.allSaid;
  if (spec.set && !doc.set) doc.set = { ask: spec.set.ask, total: items.length, items: [] };
  return doc;
}
