// The two steps of action.yml around the uploads. `build` finds the before and after pictures and makes the review;
// `report` writes the job's summary and, when asked to, one pull request comment. Everything comes in through the
// environment, never through a script's text, and nothing here needs a token except the comment.
import { readFileSync, writeFileSync, appendFileSync, mkdirSync, copyFileSync, rmSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { spawnSync } from 'node:child_process';
import { findShots, settle, buildReview, projectRoot, plural } from './shots.mjs';
import { ran } from './say.mjs';

const E = process.env, one = (s) => String(s ?? '').replace(/[\r\n]+/g, ' ').trim();
const output = (o) => { const t = Object.entries(o).map(([k, v]) => `${k}=${one(v)}\n`).join(''); if (E.GITHUB_OUTPUT) appendFileSync(E.GITHUB_OUTPUT, t); else console.log(t); };
const escCmd = (s) => one(s).replace(/%/g, '%25');
const say = (kind, title, text) => console.log(`::${kind} title=${escCmd(title).replace(/:/g, '%3A').replace(/,/g, '%2C')}::${escCmd(text)}`);
const event = () => { try { return JSON.parse(readFileSync(E.GITHUB_EVENT_PATH, 'utf8')); } catch { return {}; } };
const git = (cwd, ...a) => { const r = spawnSync('git', a, { cwd, encoding: 'utf8' }); return r.status === 0 ? r.stdout.trim() : ''; };
const place = () => join(E.RUNNER_TEMP || tmpdir(), 'betterartifacts');

/* What to compare the branch with. GitHub checks a pull request out as its merge, one commit deep: the merge's first parent is
 * the branch it goes into, and it can be fetched by its name. */
function baseCommit(root, wanted) {
  const have = (c) => c && git(root, 'rev-parse', '--verify', '--quiet', '--end-of-options', `${c}^{commit}`), ev = event();
  const fetch = (c) => { spawnSync('git', ['fetch', '--no-tags', '--depth=1', 'origin', c], { cwd: root, stdio: 'ignore' }); };
  if (wanted) { const at = () => have(wanted) || have(`origin/${wanted}`); if (at()) return at(); if (/^[\w./-]+$/.test(wanted) && !wanted.startsWith('-')) fetch(wanted); return at() || have('FETCH_HEAD'); }
  const parents = [...git(root, 'cat-file', '-p', 'HEAD').split('\n\n')[0].matchAll(/^parent ([0-9a-f]+)$/gm)].map((m) => m[1]);
  const c = ev.pull_request ? (parents.length > 1 ? parents[0] : ev.pull_request.base?.sha) : /^0*$/.test(ev.before || '') ? '' : ev.before;
  if (!/^[0-9a-f]{40,64}$/.test(c || '')) return '';
  if (!have(c)) fetch(c);
  return have(c);
}

async function build() {
  const name = one(E.IN_NAME).replace(/[^\w.-]+/g, '-').replace(/^[-.]+|[-.]+$/g, '') || 'before-after-review', out = join(place(), name), root = projectRoot();
  const runner = one(E.IN_RUNNER).replace(/^auto$/, ''), before = one(E.IN_BEFORE), after = one(E.IN_AFTER), at = before || after ? [before, after] : one(E.IN_PATH) && one(E.IN_PATH) !== '.' ? [one(E.IN_PATH)] : [];
  if (at.length === 2 && !(before && after)) throw new Error('give both "before" and "after", or neither');
  const ofGit = async () => { const base = baseCommit(root, one(E.IN_BASE)); return base ? settle(await findShots({ at: runner === 'git' ? at : [], base, committed: true }), { root }) : null; };
  // tests that pass often leave nothing at all, not even their folder: that must not turn a green job red
  let r = null, note = '';
  if (runner !== 'git' && !one(E.IN_BASE)) try { r = await settle(await findShots({ at, runner, out }), { root }); } catch (e) { if (at.length === 2 || !/^no (visual test results|file or folder)/.test(e.message)) throw e; note = `${at.length && !existsSync(at[0]) ? `${at[0]} is not there` : `No results${runner ? ` from ${runner}` : ''} here`}. That is so when every test passed, and also when they ran somewhere else`; }
  if (!r?.items.length && at.length < 2) r = (await ofGit()) || r; // the tests are happy: then the pictures this branch itself changes
  if (!r && one(E.IN_BASE)) throw new Error(`git knows no branch or commit "${one(E.IN_BASE)}" here, and origin has none either: check "base"`);
  rmSync(out, { recursive: true, force: true });
  // nothing was compared at all: say so, not that nothing changed
  const none = r ? '' : `${note ? `${note}. There was also` : 'There was'} nothing to compare the pictures in git with (a branch's first push, or a run started by hand): name it with "base".`, said = r?.say || [];
  if (none) say('notice', 'Before/after review', none);
  for (const s of said) say('notice', 'Before/after review', s);
  const state = { name, from: r?.name || '', count: r?.items.length || 0, same: r?.same || 0, none, said, root, commit: r?.commit || '', items: (r?.items || []).map(({ file, label, group, what, share, size, before: b, after: a, replaces }) => ({ file, label, group, what, share, size, was: !!b, is: !!a, replaces })) };
  let page = '';
  mkdirSync(place(), { recursive: true });
  if (state.count) {
    const b = buildReview(r, out, { title: one(E.IN_TITLE) });
    if (b.alone) { page = join(place(), `${name}.html`); copyFileSync(b.page, page); }
    if (b.left) state.said = [...said, `The review holds the first ${b.spec.set.items.length} of ${state.count}.`];
    console.log(`Found: ${r.name}. ${plural(state.count, 'screen')} changed${r.same ? `, ${r.same} the same` : ''}.`);
  } else if (r) console.log(`${note ? `${note}. ` : ''}Found: ${r.name}. No screens changed.`);
  writeFileSync(join(place(), `${name}.json`), JSON.stringify(state));
  output({ name, changed: state.count, folder: state.count ? out : '', page, state: join(place(), `${name}.json`) });
}

/* Words from a pull request's file names and tests, made harmless in Markdown: no HTML, no link, no table cell ended, nobody mentioned. */
export const md = (s) => one(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/([\\`*_[\]|~])/g, '\\$1').replace(/([@#])(?=\w)/g, '$1\u200b').replace(/\b(https?):\/\//gi, '$1:\u200b//').replace(/\bwww\./gi, '$&\u200b').replace(/^([-+]|\d+\.)(?=\s)/, '\\$1');
export function reportText(state, { review = '', files = '', run = '', repo = '', server = 'https://github.com', head = '', most = 60 } = {}) {
  const px = (z) => (z ? `${z[0]}×${z[1]}` : ''), L = [];
  if (state.none) return `### No screens compared\n\n${md(state.none)}\n`;
  if (!state.count) return `### No screens changed\n\n${state.same ? `${plural(state.same)} compared (${md(state.from)}), all the same.` : 'No picture differs from its reference.'}\n`;
  L.push(`### ${plural(state.count, 'screen')} changed`, '');
  if (review) L.push(`**[Open the review](${review})**: one page, before beside after. Accept or reject each one, then press Send feedback, which saves a file.`, '');
  else if (files) L.push(`**[Download the review](${files})**, unzip it and open \`index.html\`: before beside after. Accept or reject each one, then press Send feedback, which saves a file.`, '');
  // A summary can't hold a picture (GitHub drops data: addresses), but it shows ones that are in the repository, and with git both sides are
  const pics = state.commit && head && repo && state.items.every((x) => x.replaces), raw = (sha, p) => `${server}/${repo}/raw/${sha}/${p.split('/').map(encodeURIComponent).join('/')}`;
  const pic = (on, sha, p) => (on ? `<img src="${raw(sha, p)}" width="220" alt="">` : '');
  L.push('| Screen | Before | After | What changed |', '|---|---|---|---|');
  for (const x of state.items.slice(0, most)) L.push(`| ${md(x.label)}${x.group ? `<br><sub>${md(x.group)}</sub>` : ''} | ${pics ? `${pic(x.was, state.commit, x.replaces)}<br>` : ''}${px(x.size.before) || (x.was ? 'yes' : 'none')} | ${pics ? `${pic(x.is, head, x.replaces)}<br>` : ''}${px(x.size.after) || (x.is ? 'yes' : 'none')} | ${x.was && x.is ? md(x.what.replace(/^Size \S+ to \S+?(, |$)/, 'New size$1') || 'Changed') : x.is ? '**New**' : '**Gone**'} |`);
  L.push('');
  if (state.items.length > most) L.push(`…and ${state.items.length - most} more in the review.`, '');
  L.push(`${state.same ? `${plural(state.same)} compared and left out: no change. ` : ''}Found by: ${md(state.from)}.`, '');
  for (const s of state.said || []) L.push(`> ${md(s)}`, '');
  if (files && run && state.items.some((x) => x.replaces)) L.push(state.commit ? '**Undo what was rejected**, in the repository:' : '**Take over what was accepted**, in the repository:', '', '```sh', `gh run download ${run} -n ${state.name} -D review-files`, `npx github:Youtouch/BetterArtifacts shots apply <the feedback file> --review review-files${state.commit ? ' --restore' : ''}`, '```', '');
  return L.join('\n');
}

async function comment(body, marker) {
  const ev = event(), n = ev.pull_request?.number, api = E.GITHUB_API_URL || 'https://api.github.com', repo = E.GITHUB_REPOSITORY;
  if (!n) return say('notice', 'Before/after review', 'No comment: this run is not for a pull request.');
  const call = async (path, how = {}) => { const r = await fetch(path.startsWith('http') ? path : `${api}/repos/${repo}${path}`, { ...how, headers: { accept: 'application/vnd.github+json', authorization: `Bearer ${E.GH_TOKEN}`, 'content-type': 'application/json', 'x-github-api-version': '2022-11-28', 'user-agent': 'betterartifacts-action' } }); if (!r.ok) throw Object.assign(new Error(`GitHub said ${r.status}`), { status: r.status }); return r.json(); };
  try {
    let old = null;
    for (let p = 1; p < 30 && !old; p++) { const list = await call(`/issues/${n}/comments?per_page=100&page=${p}`); old = list.find((c) => c.user?.type === 'Bot' && c.body?.startsWith(marker)); if (list.length < 100) break; }
    if (old) await call(`/issues/comments/${old.id}`, { method: 'PATCH', body: JSON.stringify({ body }) });
    else if (!/^### No screens/m.test(body)) await call(`/issues/${n}/comments`, { method: 'POST', body: JSON.stringify({ body }) });
    console.log(old ? 'Updated the pull request comment.' : 'Commented on the pull request, if anything changed.');
  } catch (e) { // a pull request from a fork has a token that only reads: the summary is there all the same
    say('notice', 'Before/after review', `No comment written (${e.message}). On a pull request from a fork that is expected; otherwise give the job "permissions: pull-requests: write". The job summary has the same text.`);
  }
}
async function report() {
  const state = JSON.parse(readFileSync(E.STATE, 'utf8')), ev = event();
  const link = (s) => (/^https:\/\/[\w.:-]+\/[\w./-]*$/.test(one(s)) ? one(s) : '');
  const text = reportText(state, { review: link(E.REVIEW_URL), files: link(E.FILES_URL), run: one(E.GITHUB_RUN_ID).replace(/\D/g, ''), repo: E.GITHUB_REPOSITORY, server: E.GITHUB_SERVER_URL, head: ev.pull_request?.head?.sha || E.GITHUB_SHA });
  if (E.GITHUB_STEP_SUMMARY) appendFileSync(E.GITHUB_STEP_SUMMARY, `${text}\n`); else console.log(text); // 60 rows are far under GitHub's 1 MB a step
  if (state.count) say('notice', 'Before/after review', `${plural(state.count, 'screen')} changed. ${link(E.REVIEW_URL) || link(E.FILES_URL) || 'See the job summary.'}`);
  if (one(E.IN_COMMENT) === 'true') { const marker = `<!-- betterartifacts:${state.name} -->`; await comment(`${marker}\n${text}`, marker); }
}
if (ran(import.meta.url)) await ({ build, report }[process.argv[2]] || (() => { throw new Error('usage: shots-ci.mjs build | report'); }))().catch((e) => { say('error', 'Before/after review', e.message); process.exit(1); });
