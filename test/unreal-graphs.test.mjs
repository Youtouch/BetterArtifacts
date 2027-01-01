// The graphs of a Blueprint in its review: read out of Unreal's own text, drawn on the page, compared with what was submitted last and
// with the last round, and a note on a node (engines/window/review_kit_core/graphs.py and graph.js, engines/unreal/review_window/graph.py).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { skip, Editor } from './py/window/editor.mjs';

const RIFLE = `
import logic
BP = unreal.Blueprint("/Game/Weapons/BP_Rifle").has({"Damage": 34.0, "Ammo": 30})
BP.logic = logic.rifle()
unreal.save(BP)
`;
const type = (e, el, v) => { el.value = v; for (const t of ['input', 'change']) el.dispatchEvent(new e.w.Event(t, { bubbles: true })); };
const submit = (e, form = e.d.querySelector('.ue-sheet form')) => form.dispatchEvent(new e.w.Event('submit', { bubbles: true, cancelable: true }));
const pill = (e) => { const p = e.d.querySelector('.ue-team'); return p && !p.hidden ? p.textContent : ''; };
const views = (e) => [...e.d.querySelectorAll('.rk-screens [data-screenpick]')].map((b) => b.textContent);
const onPage = (e) => e.d.querySelector('.ue-graph[data-cam="' + e.d.querySelector('.rk-screens [aria-pressed="true"]').dataset.screenpick + '"]');
const nodes = (e) => [...onPage(e).querySelectorAll('.ue-gnode[data-part]')].map((n) => [n.dataset.label, [...n.classList].filter((c) => /^ue-g(new|changed|gone)$/.test(c)).join().replace('ue-g', '')]);
const to = (e, view) => e.click(`[data-screenpick="${view}"]`);
const list = (e) => [...e.d.querySelectorAll('.ue-changed li')].map((li) => [li.children[0].textContent, li.children[1].textContent, li.children[2].textContent]);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const git = (e, ...a) => execFileSync('git', ['-c', 'user.name=Kim', '-c', 'user.email=kim@example.com', '-c', 'commit.gpgsign=false', ...a], { cwd: e.project, encoding: 'utf8' });
async function open(e, more = '') {
  await e.py(`${RIFLE}${more}\nS["selected_assets"] = [BP]\nreview_window.open_window()`);
  await e.until(() => e.d.getElementById('sel-name')?.textContent === 'Review BP_Rifle', 'the first page');
  e.click('#sel');
  await e.until(() => /The game has these values at once/.test(e.bar), 'the review');
}

test('a Blueprint: each of its graphs is a view, with its nodes, values and links, and what somebody changes comes along', { skip, timeout: 60000 }, async () => {
  const e = new Editor('graphs'); await open(e);
  assert.deepEqual(views(e), ['View', 'Event graph', 'Reload'], 'not the empty construction script, and not what Unreal made of them to run');
  to(e, 'event-graph');
  assert.deepEqual(nodes(e).map((n) => n[0]).sort(), ['Ammo In Clip', 'Apply Damage', 'Branch', 'Damage and feedback', 'Greater', 'Print String', 'ServerFire'], 'and no gray event that Unreal puts in each new one');
  const hurt = onPage(e).querySelector('[data-label="Apply Damage"]');
  assert.deepEqual([...hurt.querySelectorAll('.ue-gin')].map((p) => p.textContent), ['', 'Damaged Actor', 'Base Damage34.0', 'Damage Type Class']);
  assert.match(onPage(e).textContent, /Runs on the server/); assert.match(onPage(e).textContent, /Hit \(a "good" one\)/);
  assert.equal(onPage(e).querySelectorAll('.ue-gwires path').length, 5); assert.equal(onPage(e).querySelectorAll('.ue-gwires .ue-gorder').length, 3);
  await e.until(() => e.d.querySelector('[data-ue="logic"]').textContent === 'What changed', 'that there is nothing to compare it with so far');
  // somebody works on it, and comes back to the page
  to(e, 'view'); await sleep(400);
  await e.py('BP.logic = logic.rifle(False)'); to(e, 'event-graph');
  await e.until(() => nodes(e).some((n) => n[0] === 'Play Sound 2D'), 'the graph as it is now');
  assert.equal(views(e).length, 3); assert.deepEqual(e.pageErrors, []);
  await e.end();
});

test('what is different since it was submitted: on the nodes and links, and as a list', { skip, timeout: 60000 }, async () => {
  const e = new Editor('graphs-since'); git(e, 'init', '-q'); await e.py('S["provider"] = "Git LFS 2"');
  const commit = async (words) => { git(e, 'add', 'Content'); git(e, 'commit', '-q', '-m', words); };
  await e.py(`${RIFLE}\nBP.logic = logic.rifle(False); unreal.save(BP)`); await commit('The first rifle');
  await e.py('import logic\nBP.logic = logic.rifle(); unreal.save(BP)'); await commit('Ammo is checked');
  await open(e);
  await sleep(400); assert.equal(e.d.querySelector('[data-ue="logic"]').textContent, 'What changed', 'source control is asked once somebody looks at a graph, or presses this');
  to(e, 'event-graph');
  const badge = () => { const b = e.d.querySelector('[data-ue="logic"]'); return b.hidden ? '' : b.textContent; };
  await e.until(() => /differen/.test(badge()), 'what is different', 20000); // today's is what was submitted last, so the one before says what that changed
  assert.equal(badge(), '7 differences');
  assert.deepEqual(nodes(e).filter((n) => n[1]).sort(), [['Ammo In Clip', 'new'], ['Apply Damage', 'changed'], ['Branch', 'new'], ['Damage and feedback', 'changed'], ['Greater', 'new'], ['Play Sound 2D', 'gone']]);
  assert.match(onPage(e).querySelector('.ue-tag').textContent, /^Event Graph7 differences since [0-9a-f]{7,}, Kim$/);
  assert.equal(onPage(e).querySelectorAll('.ue-gfresh').length, 4); assert.equal(onPage(e).querySelectorAll('.ue-gcut').length, 2);
  e.click('[data-ue="logic"]');
  assert.deepEqual(list(e).slice(0, 2).sort(), [['changed', 'Apply Damage', 'Base Damage: 34.0, was 28.0'], ['changed', 'Damage and feedback', 'was Damage']]);
  assert.match(e.d.querySelector('.ue-sheet').textContent, /Kim: The first rifle/);
  to(e, 'reload'); [...e.d.querySelectorAll('.ue-changed .ue-kind')].find((b) => b.textContent === 'Branch').click();
  assert.equal(e.d.querySelector('.rk-screens [aria-pressed="true"]').dataset.screenpick, 'event-graph'); assert.equal(e.d.querySelector('.ue-sheet'), null);
  await e.until(() => onPage(e).querySelector('.ue-gflash')?.dataset.label === 'Branch', 'the node itself');
  // and any earlier one: Unreal's own window opens, and the graph is compared with it here too
  e.click('[data-ue="earlier"]'); await e.until(() => e.d.querySelector('.ue-sheet .ue-file'), 'what there is'); e.d.querySelectorAll('.ue-sheet .ue-file')[0].click();
  await e.until(() => /^Event GraphAs it was in [0-9a-f]{7,}, Kim$/.test(onPage(e)?.querySelector('.ue-tag').textContent), 'the last one, which is today\'s');
  await e.until(() => badge() === 'No difference', 'that nothing is');
  // with work that nobody submitted, it is today's against the last one
  to(e, 'view'); await sleep(400); await e.py('BP.logic = BP.logic.replace("34.000000", "40.000000")'); to(e, 'event-graph');
  await e.until(() => e.pageErrors.length || [...onPage(e).querySelectorAll('q')].some((q) => q.textContent === '40.0'), 'the value of now');
  assert.deepEqual(e.pageErrors, []); await e.end();
});

test('handed over: a colleague sees the graph that was meant, with what is different, notes a node, and what changed since in round 2', { skip, timeout: 90000 }, async () => {
  const quick = 'from review_kit_core import team, session\nteam.EVERY = 0.2; session.SAME_EVERY = 0.2\nfrom review_kit_core.together import LIVE; LIVE.called("';
  const a = new Editor('graphs-ada'), b = new Editor('graphs-kim'); await a.py(quick + 'Ada")'); await b.py(quick + 'Kim")');
  await b.py(`${RIFLE}\nBP.logic = logic.rifle(False)`); // his project has another one
  const go = async (e, files) => { const { cpSync } = await import('node:fs'); cpSync(e.project + '/ReviewKit/team', files.project + '/ReviewKit/team', { recursive: true }); };
  await open(a);
  const hand = async (e, note) => { e.click('[data-ue="hand"]'); const form = await e.until(() => e.d.querySelector('.ue-sheet form'), 'the form'); type(e, form.elements.to, 'Kim'); type(e, form.elements.note, note); const n = e.loads; submit(e, form); await e.until(() => e.loads > n && /Waiting for Kim/.test(pill(e)), 'that it is out'); };
  await hand(a, 'Is the check in the right place?'); await go(a, b);
  await b.py('S["selected_assets"] = []\nreview_window.open_window()');
  const row = (e) => [...e.d.querySelectorAll('#todo button')].find((x) => /BP_Rifle/.test(x.textContent));
  (await b.until(() => row(b), 'it in the list', 15000)).click(); await b.until(() => pill(b) === 'From Ada', 'the review');
  to(b, 'event-graph'); assert.ok(nodes(b).some((n) => n[0] === 'Branch'), 'hers, not his own');
  const part = onPage(b).querySelector('[data-label="Branch"]').dataset.part; assert.match(part, /^branch-[0-9a-f]{4}$/);
  b.w.ReviewKit.open({ format: 'betterartifacts.feedback/1.3', review: b.w.ReviewKit.config.review, round: 1, reviewer: 'Kim', comments: { elements: { [part]: 'Check this on the server only' } } });
  b.click('[data-ue="answer"]'); const form = b.d.querySelector('.ue-sheet form'); form.querySelector('input[value="changes-required"]').click(); submit(b, form); await b.until(() => /^You /.test(pill(b)), 'that the answer is out');
  await go(b, a); await a.until(() => /Kim asks for changes/.test(pill(a)), 'the answer', 15000);
  await a.py('BP.logic = BP.logic.replace("34.000000", "20.000000")'); to(a, 'event-graph');
  await a.until(() => a.d.querySelector('[data-ue="logic"]').textContent === '1 difference', 'what she changed since she handed it over');
  await hand(a, 'Less damage'); await go(a, b);
  b.d.querySelector('[data-ue="home"]')?.click(); (await b.until(() => row(b), 'round 2 in the list', 15000)).click();
  await b.until(() => pill(b) === 'From Ada', 'round 2'); to(b, 'event-graph');
  assert.match(onPage(b).querySelector('.ue-tag').textContent, /1 difference since round 1$/);
  assert.deepEqual(nodes(b).filter((n) => n[1]), [['Apply Damage', 'changed']]);
  for (const e of [a, b]) { assert.deepEqual(e.pageErrors, []); await e.end(); }
});

test('a material: its expressions, with what hangs on which input, in the page for others too', { skip, timeout: 60000 }, async () => {
  const e = new Editor('graphs-material');
  await e.py(`import logic\nM = unreal.Material("/Game/M/M_Paint", {"Roughness": 0.4})\nM.logic = logic.paint()\nS["selected_assets"] = [M]\nreview_window.open_window()`);
  await e.until(() => e.d.getElementById('sel-name')?.textContent === 'Review M_Paint', 'the first page'); e.click('#sel');
  await e.until(() => /Live in the viewport/.test(e.bar), 'the review');
  assert.ok(views(e).includes('Material graph'), views(e).join()); to(e, 'material-graph');
  assert.deepEqual(nodes(e).map((n) => n[0]).sort(), ['Glow', 'M_Paint', 'Multiply', 'Roughness', 'Roughness', 'Texture Sample', 'Tint']);
  assert.equal(onPage(e).querySelectorAll('.ue-gwires path').length, 6);
  assert.match(onPage(e).querySelector('[data-label="M_Paint"]').textContent, /Base Color.*Roughness.*Emissive Color.*Blend Mode/);
  const html = await e.py('out = W.session.page_for("Sam", "Ada")'); assert.match(html, /"Material graph"/);
  assert.deepEqual(e.pageErrors, []); await e.end();
});

test('the parts of Unreal\'s text that only some graphs have: folded up nodes, signs, control rigs, two nodes with one number', () => {
  const py = `
import sys, json
sys.path[:0] = ['engines/window', 'engines/unreal', 'test/py/window']
from review_window import graph
from review_kit_core import graphs as G
def ob(cls, name, *more): return 'Begin Object Class=/Script/Engine.%s Name="%s"\\n%s\\nEnd Object\\n' % (cls, name, '\\n'.join(more))
hang = lambda to, n=0: "(Expression=\\"/Script/Engine.X'M:%s'\\",OutputIndex=%d)" % (to, n)
E = 'MaterialExpression'
m = graph.material('Begin Object Class=/Script/Engine.Material Name="M"\\n'
  + ob(E + 'Constant', 'A', 'R=0.5') + ob(E + 'Composite', 'C', 'SubgraphName="Dirt"') + ob(E + 'Composite', 'D', 'SubgraphName="Dirt"')
  + ob(E + 'OneMinus', 'I', 'Input=' + hang('A'), 'SubgraphExpression="/Script/Engine.X\\'M:C\\'"') + ob(E + 'Abs', 'J', 'Input=' + hang('I'), 'SubgraphExpression="/Script/Engine.X\\'M:C\\'"')
  + ob(E + 'Saturate', 'K', 'Input=' + hang('J'), 'SubgraphExpression="/Script/Engine.X\\'M:D\\'"') + ob(E + 'Multiply', 'B', 'A=' + hang('J'), 'B=' + hang('K')) + 'End Object\\n')
pin = lambda id, name, out=0, to='', more='', cat='real': 'CustomProperties Pin (PinId=%s,PinName="%s"%s,PinType.PinCategory="%s"%s%s)' % (id, name, ',Direction="EGPD_Output"' if out else '', cat, ',LinkedTo=(%s,)' % to if to else '', more)
fn = lambda f, lib='KismetMathLibrary': "FunctionReference=(MemberParent=\\"/Script/CoreUObject.Class'/Script/Engine.%s'\\",MemberName=\\"%s\\")" % (lib, f)
exe = ',PinType.PinSubCategoryObject="/Script/CoreUObject.ScriptStruct\\'/Script/ControlRig.ControlRigExecuteContext\\'"'
b = graph.graphs('Begin Object Class=/Script/Engine.Blueprint Name="BP"\\n' + ''.join(ob('EdGraph', g,
    ob('K2Node_CallFunction', 'N1', 'NodeGuid=AAAA', fn('Multiply_DoubleDouble'), pin('P1', 'ReturnValue', 1, 'N 2 P2')),
    ob('K2Node_CallArrayFunction', 'N 2', 'NodeGuid=BBBB', fn('Array_Length', 'KismetArrayLibrary'), pin('P2', 'TargetArray')),
    ob('ControlRigGraphNode', 'R', 'NodeGuid=CCCC', 'ModelNodePath="Spine|SetTransform_1_2"', pin('E', 'SetTransform_1_2.ExecuteContext', more=exe, cat='struct'), pin('V', 'SetTransform_1_2.Value', cat='struct'), pin('X', 'SetTransform_1_2.Value.X', more=',ParentPin=R V')))
    for g in ('First', 'Second')) + 'End Object\\n')
print(json.dumps({'m': [[g['name'], [n['t'] for n in g['nodes']], len(g['links']), [[p['n'] for p in n.get('in', []) + n.get('out', [])] for n in g['nodes'] if n['t'] == 'Dirt']] for g in m], 'lost': sum(len(g['links']) for g in m),
  'b': [[g['name'], [[n['t'], n['s'], n['k'], [[p['n'], p['g']] for p in n.get('in', [])]] for n in g['nodes']], len(g['links'])] for g in b], 'ids': len({n['id'] for g in b for n in g['nodes']}),
  'same': [G.differs(G.compare(G.clean(x), G.clean(x))) for x in (m, b)]}))`;
  const r = spawnSync(process.platform === 'win32' ? 'python' : 'python3', ['-c', py], { cwd: new URL('..', import.meta.url), encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  const got = JSON.parse(r.stdout);
  assert.deepEqual(got.m.map((g) => g[0]), ['Material graph', 'Dirt', 'Dirt 2'], 'each folded up node has a page of its own');
  assert.deepEqual(got.m[0], ['Material graph', ['0.5', 'Dirt', 'Dirt', 'Multiply', 'M'], 4, [['One Minus', 'Abs'], ['Saturate', 'Saturate']]], 'and the links that go into it end at it');
  assert.deepEqual(got.m[1].slice(1, 3), [['One Minus', 'Abs'], 1]);
  assert.deepEqual(got.b[0], ['First', [['×', 'Multiply', 'op', []], ['LENGTH', 'Length', 'op', [['Target Array', 'float']]], ['Set Transform', '', 'call', [['Execute Context', 'exec'], ['Value', 'struct']]]], 1]);
  assert.equal(got.ids, 6, 'every node has a number of its own, also where somebody copied a graph');
  assert.deepEqual(got.same, [false, false]);
});
