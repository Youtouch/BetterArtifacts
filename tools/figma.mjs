#!/usr/bin/env node
// Figma, with your own token, through Figma's REST API and nothing else:
//   betterartifacts figma comments <file link> [--out folder] [--resolved]              open comments as a digest and a feedback file
//   betterartifacts figma review <frame link> <frame link...> [--out folder] [--title t] [--question q] [--scale 2]
//   betterartifacts figma send <feedback.json...> [file link] [--all] [--dry] [--yes] [--review review.json]
// The token is read from FIGMA_TOKEN, goes only to api.figma.com as a header, and is never written or printed.
// Endpoints, scopes and limits: https://developers.figma.com/docs/rest-api/ and npm @figma/rest-api-spec.
import { readFileSync, writeFileSync, existsSync, mkdirSync, statSync, readdirSync } from 'node:fs';
import { join, dirname, relative, resolve } from 'node:path';
import { createInterface } from 'node:readline/promises';
import { figmaLink, commentsFeedback, commentNodes, framesIn, framesReview, notesToPost, notPosted, postBody } from '../connect/figma-notes.mjs';
import { feedbackOf } from '../connect/notes.mjs';
import { compactJson } from './review.mjs';
import { ME, guide, word, ran } from './say.mjs';

const SCOPES = { comments: ['file_comments:read', 'file_content:read'], review: ['file_content:read', 'file_comments:read'], send: ['file_comments:read', 'file_comments:write'] };
const needs = (what) => `a token with ${SCOPES[what].join(' and ')}`;
const HOW = 'In Figma: Settings > Security > Personal access tokens > Generate new token';
const rel = (p) => relative(process.cwd(), resolve(p)) || '.';
const span = (s) => (s < 90 ? `${Math.ceil(s)} seconds` : s < 5400 ? `${Math.ceil(s / 60)} minutes` : s < 172800 ? `${Math.ceil(s / 3600)} hours` : `${Math.ceil(s / 86400)} days`);

/** Calls to the API. A limit is waited out when Figma asks for a minute or less, and otherwise said in words. */
export function figmaApi({ token, api = 'https://api.figma.com', what = 'comments', log = console.log, sleep = (s) => new Promise((r) => setTimeout(r, s * 1000)), patience = 65 }) {
  token = String(token || '').trim();
  if (!token) throw new Error(`Figma needs your own token in FIGMA_TOKEN: ${needs(what)}. ${HOW}. Then, for this terminal: export FIGMA_TOKEN=… (PowerShell: $env:FIGMA_TOKEN="…"). Without a token, save the API's answer and use: ${ME} import figma <comments.json>`);
  if (!/^[\x21-\x7e]+$/.test(token)) throw new Error('FIGMA_TOKEN has spaces or odd characters in it: copy the token again'); // never let fetch quote it in an error
  return async function call(path, body) {
    for (let tries = 0; ; tries++) {
      let r;
      try {
        // a redirect would carry the token to another host, so there are none
        r = await fetch(api + path, { method: body ? 'POST' : 'GET', redirect: 'error', signal: AbortSignal.timeout(120000), headers: { 'X-Figma-Token': token, ...(body ? { 'Content-Type': 'application/json' } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
      } catch (e) { throw new Error(`could not reach Figma (${e.name === 'TimeoutError' ? 'no answer in two minutes' : e.cause?.code || e.cause?.message || e.message}). Check the connection and run it again`); }
      const text = await r.text();
      let d = {};
      try { d = JSON.parse(text); } catch {}
      if (r.ok) return d;
      const said = String(d.err || d.message || '').slice(0, 300).split(token).join('…');
      if (r.status === 429) {
        const wait = Number(r.headers.get('retry-after')) || 60, seat = r.headers.get('x-figma-rate-limit-type');
        if (wait <= patience && tries < 4) { log(`Figma asks to slow down: waiting ${span(wait)}`); await sleep(wait); continue; }
        throw Object.assign(new Error(`Figma's limit for this token is reached: try again in ${span(wait)}.${seat === 'low' ? ' A View or Collab seat may read files only a few times a month; a Dev or Full seat may do it every minute.' : ''}`), { status: 429 });
      }
      if (r.status === 403) throw Object.assign(new Error(`Figma refused${said ? ` ("${said}")` : ''}. This needs ${needs(what)}, not expired, from an account that can open the file. ${HOW}`), { status: 403 });
      if (r.status === 404) throw Object.assign(new Error('Figma has no such file, or this token\'s account can\'t open it. Check the link, and that the file is shared with you'), { status: 404 });
      throw Object.assign(new Error(`Figma answered ${r.status}${said ? `: ${said}` : ''}`), { status: r.status });
    }
  };
}
const list = (ids) => encodeURIComponent(ids.join(','));
// The frames with all they hold. Very big ones time out as 400 or 500 (Figma's errors page): then only their first layers.
async function nodesAnswer(call, key, ids) {
  try { return await call(`/v1/files/${key}/nodes?ids=${list(ids)}`); }
  catch (e) { if (![400, 500, 502, 503, 504].includes(e.status)) throw e; return call(`/v1/files/${key}/nodes?ids=${list(ids)}&depth=2`); }
}
const getComments = async (call, key) => (await call(`/v1/files/${key}/comments`)).comments || [];

async function comments(args, { call, log, out, flags }) {
  if (args.length !== 1) throw new Error(`usage: ${ME} figma comments <file link> [--out folder] [--resolved]`);
  const link = figmaLink(args[0]), c = await getComments(call, link.key);
  const ids = commentNodes(c, { resolved: flags.resolved });
  let nodes = null;
  if (ids.length) try { nodes = await nodesAnswer(call, link.key, ids); } catch (e) { log(`note: no names for the frames and layers: ${e.message}`); }
  const r = commentsFeedback({ comments: c, nodes, link, name: nodes?.name || '', resolved: flags.resolved });
  if (!r.count) return log(`no open comments in ${link.name || 'this file'}${r.resolved ? ` (${r.resolved} resolved: add --resolved to read them)` : ''}`);
  const file = join(out || '.', `${r.doc.review}.feedback.json`);
  mkdirSync(dirname(resolve(file)), { recursive: true });
  writeFileSync(file, JSON.stringify(r.doc, null, 1) + '\n');
  log(r.doc.digest);
  log(`\nwrote ${rel(file)}. For a tracker or another app: ${ME} export ${word(rel(file))} --to <app>`);
}

async function review(args, { call, log, out, flags, download }) {
  const usage = `usage: ${ME} figma review <link to today's frame> <link to another...> [--out folder] [--title t] [--question q] [--scale 1|2|3|4]`;
  if (!args.length) throw new Error(usage);
  let last = null;
  const links = args.map((a) => { // "12:34" after a link is another frame of the same file
    if (/^I?\d+[:-]\d+(;\d+[:-]\d+)*$/.test(a) && last) return { ...last, node: a.replace(/(\d)-(?=\d)/g, '$1:') };
    last = figmaLink(a);
    if (!last.node) throw new Error('this link names no frame: in Figma, right-click the frame, Copy/Paste as > Copy link to selection');
    return last;
  });
  const scale = flags.scale == null ? 0 : +flags.scale;
  if (flags.scale != null && !(scale >= 0.01 && scale <= 4)) throw new Error(`--scale ${flags.scale}: a number from 0.01 to 4`);
  const keys = [...new Set(links.map((l) => l.key))], got = {}, frames = [];
  for (const k of keys) { const d = await nodesAnswer(call, k, [...new Set(links.filter((l) => l.key === k).map((l) => l.node))]); got[k] = { d, comments: [] }; }
  for (const l of links) {
    const n = got[l.key].d.nodes?.[l.node]?.document;
    if (!n) throw new Error(`no layer ${l.node} in "${got[l.key].d.name || l.name}": copy the link again, the frame may have been deleted`);
    const all = framesIn(n), take = all.slice(0, 6);
    if (!all.length) throw new Error(`"${n.name}" holds no frame to show: choose a frame, or a section with frames in it`);
    if (all.length > take.length) log(`note: "${n.name}" holds ${all.length} frames: the first six are taken; link to the ones you want for others`);
    for (const f of take) if (!frames.some((x) => x.key === l.key && x.node.id === f.id)) frames.push({ key: l.key, kind: l.kind, node: f, about: keys.length > 1 ? `in ${l.main ? 'the branch ' : ''}"${got[l.key].d.name || l.name}"` : '' });
  }
  for (const k of keys) try { got[k].comments = await getComments(call, k); } catch (e) { log(`note: made without its comments: ${e.message}`); }
  for (const f of frames) f.comments = got[f.key].comments;
  const file = got[keys[0]].d.name || '', r = framesReview({ frames, title: flags.title, question: flags.question, file, answers: keys.map((k) => got[k].d) });
  const dir = out || r.spec.review, at = join(dir, 'review.json');
  if (existsSync(at)) throw new Error(`${rel(at)} exists: choose another folder with --out`);
  // the pictures first, so a failed one leaves no half review behind
  const pics = new Map();
  for (const k of keys) {
    const of = frames.map((f, i) => ({ f, o: r.spec.options[i] })).filter((x) => x.f.key === k), ids = of.map((x) => x.f.node.id);
    const big = Math.max(...of.map((x) => Math.max(...x.o.figma.box.slice(2)))), s = scale || (big <= 1600 ? 2 : 1);
    // the frame's own bounds: otherwise a shadow makes the picture bigger than the frame and every mark slips
    const urls = async () => { const d = await call(`/v1/images/${k}?ids=${list(ids)}&format=png&scale=${s}&use_absolute_bounds=true`); if (d.err) throw new Error(`Figma could not export the frames: ${d.err}`); return d.images || {}; };
    let have = await urls(), again = false;
    for (const { f, o } of of) for (;;) {
      if (!have[f.node.id]) throw new Error(`Figma could not draw "${o.label}": it may be empty or hidden`);
      const b = await download(have[f.node.id]);
      if (b) { pics.set(`frames/${o.id}.png`, b); break; }
      if (again) throw new Error(`the picture of "${o.label}" could not be downloaded: run it again`);
      again = true; have = await urls(); // the link had expired
    }
  }
  const put = (name, data) => { const p = join(dir, name); mkdirSync(dirname(resolve(p)), { recursive: true }); writeFileSync(p, data); };
  for (const [name, b] of pics) put(name, b);
  for (const { name, doc } of r.others) put(name, JSON.stringify(doc, null, 1) + '\n');
  put('review.json', compactJson(r.spec));
  const n = r.others.reduce((t, x) => t + Object.values(x.doc.options).reduce((a, o) => a + o.marks.length, 0), 0);
  log(`wrote ${rel(at)}: ${r.spec.options.map((o) => `${o.id} "${o.label}"`).join(', ')}${n ? `, with ${n} open comment${n === 1 ? '' : 's'} from Figma` : ''}`);
  log(`Then: ${ME} build ${word(rel(at))} ${word(rel(join(dir, 'out')))}`);
  log(`When the feedback is in: ${ME} figma send <feedback.json> puts the notes on the frames as comments.`);
}

async function send(args, { call, log, flags, ask }) {
  const usage = `usage: ${ME} figma send <feedback.json...> [file link] [--all] [--dry] [--yes] [--review review.json]`;
  const link = args.filter((a) => /figma\.com\//i.test(a)), files = args.filter((a) => !link.includes(a));
  if (!files.length || link.length > 1) throw new Error(usage);
  const read = (f) => { try { return JSON.parse(readFileSync(f, 'utf8')); } catch (e) { throw new Error(`${f}: ${e.code === 'ENOENT' ? 'no such file' : e.message}`); } };
  const paths = files.flatMap((f) => (existsSync(f) && statSync(f).isDirectory() ? readdirSync(f).filter((n) => /\.feedback\.json$/i.test(n)).sort().map((n) => join(f, n)) : [f]));
  const docs = paths.map((f) => { try { return feedbackOf(read(f)); } catch (e) { throw new Error(e.message.startsWith(f) ? e.message : `${f}: ${e.message}`); } });
  if (!docs.length) throw new Error(`no feedback file in ${files.join(', ')}`);
  if (docs.length > 1 && docs.some((d) => d.review !== docs[0].review)) throw new Error('these files are from different reviews: send one review at a time');
  if (docs.some((d) => d.source?.app === 'figma')) throw new Error('these notes came from Figma: they are there already');
  // the review.json knows each option's frame too, for notes that are on no spot
  const near = [flags.review, ...paths.flatMap((f) => [join(dirname(f), 'review.json'), join(dirname(f), '..', 'review.json')])].filter(Boolean);
  let spec = null;
  for (const f of near) if (existsSync(f)) { const s = read(f); if (s.review === docs[0].review) { spec = s; break; } if (f === flags.review) throw new Error(`${f} is the review "${s.review}", not "${docs[0].review}"`); } else if (f === flags.review) throw new Error(`${f}: no such file`);
  const { posts, lost } = notesToPost(docs, { spec, all: flags.all }), key = link.length ? figmaLink(link[0]).key : '';
  const home = posts.find((p) => p.key)?.key || spec?.options?.find((o) => o.figma)?.figma.key || key;
  if (!posts.length) throw new Error(lost.length ? 'these notes name no Figma frame: this works for reviews made with "figma review". Point to that review with --review review.json' : 'nothing here asks for a change');
  if (!home) throw new Error('these notes don\'t say which Figma file they answer: add its link');
  for (const p of posts) p.key ||= home;
  if (key) { const other = [...new Set(posts.map((p) => p.key))].filter((k) => k !== key); if (other.length) { log(`note: ${posts.filter((p) => p.key !== key).length} of the notes are on frames of another file or branch, and left out`); posts.splice(0, posts.length, ...posts.filter((p) => p.key === key)); if (!posts.length) throw new Error('none of these notes is on a frame of that file'); } }
  const todo = [];
  for (const k of new Set(posts.map((p) => p.key))) todo.push(...notPosted(posts.filter((p) => p.key === k), await getComments(call, k)));
  const there = posts.length - todo.length;
  for (const x of lost) log(`left out ${x.ref}: no frame known for option ${x.option}${spec ? '' : ' (--review review.json tells it)'}`);
  if (there) log(`${there} already in Figma`);
  if (!todo.length) return log('nothing new to post');
  log(`${todo.length} comment${todo.length === 1 ? '' : 's'} to post, in your name:`);
  for (const p of todo) log(`  ${p.reply ? p.frame : `"${p.frame}" at ${p.x},${p.y}px`}: ${p.message.replace(/[\s\x00-\x1f\x7f-\x9f]+/g, ' ').slice(0, 200)}`);
  if (flags.dry) return log('nothing was posted (--dry)');
  if (!flags.yes) { const a = await ask(`Post ${todo.length === 1 ? 'it' : 'them'} to Figma, where everyone with the file can read ${todo.length === 1 ? 'it' : 'them'}? y/N `); if (!/^y(es)?$/i.test(String(a || '').trim())) return log('nothing was posted'); }
  let done = 0;
  for (const p of todo) {
    try { await call(`/v1/files/${p.key}/comments`, postBody(p)); done++; }
    catch (e) { throw new Error(`${done} of ${todo.length} posted, then ${p.ref} failed: ${e.message}. Run the same command again: what is there is not posted twice`); }
  }
  log(`posted ${done} comment${done === 1 ? '' : 's'}`);
}

/** The command. Everything that reaches outside can be given, for the tests: api, token, ask, log, sleep. */
export async function figma(argv, { api, token = process.env.FIGMA_TOKEN, log = console.log, sleep, ask } = {}) {
  const cmd = argv[0], args = argv.slice(1), flags = {}, rest = [];
  const COMMANDS = { comments, review, send }, TAKES = { comments: ['out', 'resolved'], review: ['out', 'title', 'question', 'scale'], send: ['all', 'dry', 'yes', 'review'] };
  const usage = `usage:
  ${ME} figma comments <file link> [--out folder] [--resolved]
      open comments, as text for an agent and as a feedback file for another app; --resolved: the resolved ones too
  ${ME} figma review <frame link> <frame link...> [--out folder] [--title t] [--question q] [--scale 2]
      a review.json of the frames, the first one as today, with their pictures and open comments; build it with "build"
  ${ME} figma send <feedback.json...> [file link] [--all] [--dry] [--yes] [--review review.json]
      the notes as comments on the frames. It shows them and asks first; --dry only shows them, --yes doesn't ask,
      --all takes likes too, --review is the review.json when it isn't beside the feedback
It reads your token from FIGMA_TOKEN (${HOW}).
Guide: ${guide('connect/figma.md')}`;
  if (argv.some((a) => a === '--help' || a === '-h') || cmd === 'help') return log(usage);
  if (!Object.hasOwn(COMMANDS, cmd ?? '')) throw new Error(usage);
  for (let i = 0; i < args.length; i++) {
    const m = /^--([a-z]+)(?:=(.*))?$/s.exec(args[i]);
    if (!m) { rest.push(args[i]); continue; }
    if (m[1] === 'token') throw new Error('keep the token off the command line, where the shell\'s history keeps it: put it in FIGMA_TOKEN');
    if (!TAKES[cmd].includes(m[1])) throw new Error(`--${m[1]}: figma ${cmd} takes ${TAKES[cmd].map((x) => `--${x}`).join(', ')}`);
    if (['resolved', 'all', 'dry', 'yes'].includes(m[1])) flags[m[1]] = true;
    else { flags[m[1]] = m[2] ?? args[++i]; if (flags[m[1]] === undefined || (m[2] === undefined && /^--/.test(flags[m[1]]))) throw new Error(`--${m[1]} needs a value`); }
  }
  if (!rest.length) return COMMANDS[cmd](rest, { flags }); // its usage, before asking for a token
  const call = figmaApi({ token, api, what: cmd, log, sleep });
  ask ||= async (q) => {
    if (!process.stdin.isTTY) { log('nobody here to ask: add --yes to post them'); return ''; }
    const rl = createInterface({ input: process.stdin, output: process.stdout });
    try { return await rl.question(q); } finally { rl.close(); }
  };
  // the pictures are on another host, which gets no token
  const download = async (url) => {
    let r;
    try { r = await fetch(url, { signal: AbortSignal.timeout(120000) }); } catch { return null; }
    const b = r.ok ? Buffer.from(await r.arrayBuffer()) : null;
    return b && b.length > 8 && b.readUInt32BE(0) === 0x89504e47 ? b : null;
  };
  return COMMANDS[cmd](rest, { call, log, flags, out: flags.out, ask, download });
}
if (ran(import.meta.url)) {
  try { await figma(process.argv.slice(2)); } catch (e) { console.error(/^usage/.test(e.message) ? e.message : `error: ${e.message}`); process.exit(1); }
}
