// Values in code (tools/code-values.mjs, connect/color.mjs, connect/to/css.mjs, connect/to/design-tokens.mjs): read for a page, written back in place.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdtempSync, cpSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { codeTokens, setCode } from '../tools/code-values.mjs';
import { applyToFiles } from '../tools/review.mjs';
import { exportNotes, connections } from '../tools/connect.mjs';
import { cssToHex, cssLike } from '../connect/color.mjs';

const root = fileURLToPath(new URL('..', import.meta.url)), cli = join(root, 'bin/betterartifacts.mjs'), code = join(root, 'test/code');
/** The lines that changed: ['old => new', ...]; everything else must be the same, byte for byte. */
function changed(a, b) {
  const A = a.split('\n'), B = b.split('\n');
  assert.equal(A.length, B.length);
  return A.flatMap((x, i) => (x === B[i] ? [] : [`${x.trim()} => ${B[i].trim()}`]));
}
const set = (text, rel) => (field, value) => { const r = setCode(text, field, value, rel); return r.why ? r.why : r.same ? 'same' : changed(text, r.text).join('\n'); };

const CSS = `@charset "utf-8";
/* :root { --accent: red; } is not a value */
@import url(https://fonts.example/a;b.css);
:root {
  --accent: #3b5bdb;      /* the brand; keep */
  --Soft: rgba(59, 91, 219, .12);
  --radius: 0.5rem !important;
  --gap : 12px;
  --zero: 0;
  --shadow: 0 1px 2px rgb(0 0 0 / 0.05);
  --font: "Inter", system-ui;
  --link: var(--accent);
  --fade: .15s;
  --content: "}; --x: 1";
  --twice: 1px; --twice: 2px
}
[data-theme="dark"] { --accent: oklch(70.4% 0.191 22.216); --gap: 8px }
@media (prefers-color-scheme: dark) { :root { --accent: hsl(210 40% 60%); } }
@layer base { :root { --primary: 222.2 47.4% 11.2%; } .card { padding: 16px 8px; opacity: .9 } }
`;

test('css: what a page can change is read, from the block that was asked for', () => {
  const t = codeTokens(CSS, 'src/a.css');
  assert.deepEqual(t, {
    accent: 'color =#3b5bdb ~src/a.css#:root/--accent', soft: 'color =#3b5bdb1f ~src/a.css#:root/--Soft', radius: '0..1.5/0.01 =0.5 ~src/a.css#:root/--radius ?In rem',
    gap: 'px 0..36/1 =12 ~src/a.css#:root/--gap', zero: '0..10/1 =0 ~src/a.css#:root/--zero', shadow: 'text =0_1px_2px_rgb(0_0_0_/_0.05) ~src/a.css#:root/--shadow',
    font: 'text ="Inter",_system-ui ~src/a.css#:root/--font', fade: 's 0..1/0.01 =0.15 ~src/a.css#:root/--fade', primary: 'color =#0f172a ~src/a.css#:root/--primary',
  }, 'not a comment, a string, a value set twice, or one that follows another');
  const dark = { accent: 'color =#ff6467 ~a.css#[data-theme%3Ddark]/--accent', gap: 'px 0..24/1 =8 ~a.css#[data-theme%3Ddark]/--gap' };
  assert.deepEqual(codeTokens(CSS, 'a.css', '[data-theme="dark"]'), dark);
  assert.deepEqual(codeTokens(CSS, 'a.css', '[data-theme=dark]'), dark);
  assert.deepEqual(Object.values(codeTokens(CSS, 'a.css', '@media (prefers-color-scheme: dark) :root')), ['color =#7099c2 ~a.css#@media%20(prefers-color-scheme:%20dark)%20:root/--accent']);
  assert.deepEqual(codeTokens(CSS, 'a.css', '.card').opacity, '0..1/0.01 =0.9 ~a.css#.card/opacity');
  assert.deepEqual(codeTokens('', 'a.css'), {});
});

test('css: a value is written in its own unit and notation, and nothing else moves', () => {
  const s = set(CSS, 'a.css');
  assert.equal(s(':root/--accent', '#ff8800'), '--accent: #3b5bdb;      /* the brand; keep */ => --accent: #ff8800;      /* the brand; keep */');
  assert.equal(s(':root/--radius', '0.75'), '--radius: 0.5rem !important; => --radius: 0.75rem !important;');
  assert.equal(s(':root/--gap', '16'), '--gap : 12px; => --gap : 16px;');
  assert.equal(s(':root/--gap', '16px'), '--gap : 12px; => --gap : 16px;');
  assert.equal(s(':root/--fade', '0.3'), '--fade: .15s; => --fade: .3s;');
  assert.equal(s(':root/--Soft', '#ff880080'), '--Soft: rgba(59, 91, 219, .12); => --Soft: rgba(255, 136, 0, 0.5);');
  assert.match(s('[data-theme="dark"]/--accent', '#2ee6c5'), /oklch\(83\.06% 0\.1467 176\.633\); --gap: 8px }$/);
  assert.match(s('@media (prefers-color-scheme: dark) :root/--accent', '#2ee6c5'), /=> .*hsl\(169\.2 78\.6% 54\.1%\)/);
  assert.match(s(':root/--primary', '#2ee6c5'), /=> .*--primary: 169\.2 78\.6% 54\.1%; } .card/, 'the way shadcn and Tailwind 3 keep an hsl()');
  assert.equal(s(':root/--gap', '12'), 'same');
  const win = CSS.replace(/\n/g, '\r\n'), r = setCode(`\uFEFF${win}`, ':root/--gap', '16', 'a.css');
  assert.equal(r.text, `\uFEFF${win.replace('--gap : 12px', '--gap : 16px')}`, 'line ends and the byte order mark stay');
});

test('css: what is not certain is skipped with a reason, never guessed', () => {
  const s = set(CSS, 'a.css');
  assert.match(s('--accent', '#000000'), /set in :root and \[data-theme=dark\] and @media .* name the block, like :root\/--accent/);
  assert.match(s('--fade', '0.2'), /--fade: \.2s/, 'no block needed when there is only one');
  assert.match(s(':root/--twice', '3'), /set 2 times in :root/);
  assert.match(s(':root/--link', '#000000'), /follows other values/);
  assert.match(s(':root/--zero', '8'), /0 with no unit, so 8 could be px or rem/);
  assert.match(s('.dark/--accent', '#000000'), /not set in \.dark, only in :root/);
  assert.match(s('--nope', '1'), /no --nope in the file/);
  assert.match(s(':root/--gap', '2rem'), /not a number in px/);
  assert.match(s(':root/--accent', 'blue-ish'), /can't be written/);
  for (const bad of ['Arial; } body { display: none', '"Arial', 'a /* b', 'x)', 'a // b\nc']) assert.match(s(':root/--font', bad), /would break the file/, bad);
});

test('scss, less, Tailwind: variables, maps, @theme', () => {
  const scss = `// $gap: 1px;\n$brand: #0d6efd !default; // it's the "brand"\n$gap: 8px;\n$bp: (\n  sm: 576px, // phones\n  "md": 768px\n) !default;\n$both: $gap * 2;\n@mixin card($gap: 2px) { $gap: 4px; .a-#{$x} { color: $brand } }\n`, s = set(scss, '_v.scss');
  assert.deepEqual(codeTokens(scss, '_v.scss'), { brand: 'color =#0d6efd ~_v.scss#$brand', gap: 'px 0..24/1 =8 ~_v.scss#$gap', 'bp-sm': 'px 0..1728/1 =576 @Bp ~_v.scss#$bp.sm', 'bp-md': 'px 0..2304/1 =768 @Bp ~_v.scss#$bp.md' });
  assert.equal(s('$brand', '#ff0055'), `$brand: #0d6efd !default; // it's the "brand" => $brand: #ff0055 !default; // it's the "brand"`);
  assert.equal(s('$bp.sm', '600'), 'sm: 576px, // phones => sm: 600px, // phones');
  assert.equal(s('$gap', '10'), '$gap: 8px; => $gap: 10px;', 'the one at the top, not the one in the mixin');
  const less = '@brand: #1890ff; // main\n@media (min-width: 1px) { .a { color: @brand } }\n@pad: 4px;';
  assert.deepEqual(Object.values(codeTokens(less, 'a.less')), ['color =#1890ff ~a.less#@brand', 'px 0..12/1 =4 ~a.less#@pad']);
  assert.equal(set(less, 'a.less')('@pad', '6'), '@pad: 4px; => @pad: 6px;');
  const tw = '@import "tailwindcss";\n@theme inline {\n  --color-*: initial;\n  --color-mint: oklch(0.72 0.11 178);\n  --spacing: 0.25rem;\n  --animate-in: in .3s ease;\n  @keyframes in { 0% { opacity: 0 } }\n}';
  assert.deepEqual(Object.keys(codeTokens(tw, 'app.css')), ['color-mint', 'spacing', 'animate-in']);
  assert.match(codeTokens(tw, 'app.css').spacing, /~app\.css#@theme%20inline\/--spacing \?In rem$/);
  assert.equal(set(tw, 'app.css')('@theme inline/--spacing', '0.3'), '--spacing: 0.25rem; => --spacing: 0.3rem;');
});

test('scripts: literal values in theme objects, and only those', async () => {
  const ts = `import type { Theme } from './x';\n// brand: 'red'\nconst re = /[/"']{2}/g, n = 4 / 2;\nexport const theme: Theme<{ a: 1 }> = {\n  colors: { brand: '#3b5bdb', "on-brand": "#FFF", text: 'var(--t)' }, // keep\n  space: [0, 4], radius: '8px', dark: false, 'font size': 14 as const,\n  make: (x: number) => ({ a: 1 }), [key]: 2, big: 1_000, t: \`a\${n}b\`,\n  offset: -4,\n} as const satisfies Theme\nlet label = 'Place order'\nexport default defineConfig({ theme: { extend: { spacing: { 18: '4.5rem' } } } })\n`, s = set(ts, 'a.ts');
  const t = codeTokens(ts, 'a.ts');
  assert.deepEqual(Object.keys(t), ['theme-colors-brand', 'theme-colors-on-brand', 'theme-space-0', 'theme-space-1', 'theme-radius', 'theme-dark', 'theme-font-size', 'theme-offset', 'label', 'theme-extend-spacing-18']);
  assert.equal(t['theme-font-size'], '0..42/1 =14 @Theme ~a.ts#theme.font%20size');
  assert.deepEqual(Object.keys(codeTokens(ts, 'a.ts', 'theme.colors')), ['brand', 'on-brand']);
  assert.match(s('theme.colors.brand', '#ff8800'), /=> colors: { brand: '#ff8800', "on-brand": "#FFF", text: 'var\(--t\)' }, \/\/ keep/);
  assert.match(s('colors.on-brand', '#000000'), /"on-brand": "#000"/);
  assert.match(s('theme.radius', '12'), /radius: '12px', dark: false/);
  assert.match(s('theme.dark', 'true'), /dark: true/);
  assert.equal(s('theme.offset', '-6'), 'offset: -4, => offset: -6,');
  assert.equal(s('label', "Don't \\ stop"), "let label = 'Place order' => let label = 'Don\\'t \\\\ stop'");
  assert.match(s('theme.extend.spacing.18', '5'), /18: '5rem'/);
  assert.match(s('theme.make', '1'), /no such field/);
  assert.match(s('theme.colors.text', '#000000'), /follows other values/);
  // the changed script is still that script: Node reads it, and only this value differs
  const mjs = "export const theme = { colors: { brand: '#3b5bdb', ink: `#000` }, /* { */ cta: 'It\\'s on', radius: 4 }; // }\nexport default theme;\n", dir = mkdtempSync(join(tmpdir(), 'code-'));
  let out = mjs;
  for (const [f, v] of [['colors.brand', '#ff8800'], ['colors.ink', '#112233'], ['cta', "Say `hi` ${name}\n'ok'"], ['radius', '6.5']]) { const r = setCode(out, f, v, 'a.mjs'); assert.ok(!r.why, r.why); out = r.text; }
  writeFileSync(join(dir, 'a.mjs'), out);
  assert.deepEqual((await import(pathToFileURL(join(dir, 'a.mjs')).href)).default, { colors: { brand: '#ff8800', ink: '#123' }, cta: "Say `hi` ${name}\n'ok'", radius: 6.5 });
});

test('design tokens: both ways of writing a value, types from the group, and what follows another', () => {
  const j = `{\n  "color": { "$type": "color",\n    "brand": { "$root": { "$value": { "colorSpace": "oklch", "components": [0.72, 0.11, 178], "alpha": 1, "hex": "#46BBA5" } },\n      "link": { "$value": "{color.brand.$root}" } },\n    "old": { "$value": "#ff8800", "$description": "x" } },\n  "space": { "$type": "dimension",\n    "s": { "$value": { "value": 8, "unit": "px" } },\n    "m": {"$value":"1.5rem"} },\n  "ease": { "$type": "cubicBezier", "$value": [0, 0, 0.5, 1] },\n  "weight": { "$type": "fontWeight", "$value": 600 }\n}\n`, s = set(j, 'a.tokens.json');
  assert.deepEqual(codeTokens(j, 'a.tokens.json'), { 'color-brand': 'color =#46bba5 @Color ~a.tokens.json#color.brand.$root', 'color-old': 'color =#ff8800 @Color ~a.tokens.json#color.old', 'space-s': 'px 0..24/1 =8 @Space ~a.tokens.json#space.s', 'space-m': '0..4.5/0.1 =1.5 @Space ~a.tokens.json#space.m ?In rem', weight: '100..900/100 =600 ~a.tokens.json#weight' });
  assert.match(s('color.brand.$root', '#2ee6c5'), /"components": \[0\.8306, 0\.1467, 176\.633\], "alpha": 1, "hex": "#2EE6C5"/);
  assert.match(s('color.old', '#112233'), /{ "\$value": "#112233", "\$description": "x" }/);
  assert.match(s('space.s', '12'), /=> "s": { "\$value": { "value": 12, "unit": "px" } }/);
  assert.match(s('space.m', '2'), /=> "m": {"\$value":"2rem"}/);
  assert.match(s('weight', '700'), /"\$value": 700/);
  assert.match(s('color.brand.link', '#000000'), /it follows \{color\.brand\.\$root\}: change that one/);
  assert.match(s('ease', '1'), /made of several values/);
  assert.match(s('nope', '1'), /no such field/);
  assert.match(setCode('{ "$value": ', 'a', '1', 'a.tokens').why, /can't be read/);
});

test('colors: read from every CSS notation, and written back so they are exactly the color that was picked', () => {
  // checked against ColorAide, an independent library: 3,565 colors in 23 notations
  for (const [css, hex] of [['#abc', '#aabbcc'], ['rebeccapurple', '#663399'], ['transparent', '#00000000'], ['rgb(10% 20% 30%)', '#1a334d'], ['hsl(0.5turn 40% 50%)', '#4db3b3'], ['hwb(120 20% 20%)', '#33cc33'], ['lab(50% 20 -30)', '#856caa'], ['oklch(63.7% 0.237 25.331)', '#fb2c36'], ['color(display-p3 1 0 0)', '#ff0000'], ['var(--x)', ''], ['color-mix(in srgb, red, blue)', ''], ['oklch(from red l c h)', ''], ['1 2 3', '']]) assert.equal(cssToHex(css), hex, css);
  for (const old of ['#abc', '#AABBCC', 'red', 'rgb(1, 2, 3)', 'rgb(10 20 30 / 50%)', 'hsl(210, 40%, 98%)', '222.2 47.4% 11.2%', 'hwb(120 10% 20%)', 'lab(50% 20 -30)', 'lch(50% 30 200)', 'oklab(0.5 0.1 -0.1)', 'oklch(0.72 0.11 178)', 'color(display-p3 0.1 0.2 0.3)']) for (const hex of ['#2ee6c5', '#ffffff', '#000000', '#7f0180', '#fe0000']) assert.equal(cssToHex(cssLike(old, hex)), hex, `${old} ${hex}`);
  assert.equal(cssLike('222.2 47.4% 11.2%', '#11223380'), null, 'three bare numbers have no place for see-through');
});

test('the whole loop: new --from, a pick made on the built page, apply, and exactly those values change', () => {
  const dir = mkdtempSync(join(tmpdir(), 'loop-')), run = (...a) => { const r = spawnSync(process.execPath, [cli, ...a], { cwd: dir, encoding: 'utf8' }); return r.stdout + r.stderr; };
  cpSync(join(code, 'src'), join(dir, 'src'), { recursive: true });
  assert.match(run('new', 'r0/card', '--from', 'src/styles.css'), /also sets values in \[data-theme=dark\]: name one with #/);
  const said = run('new', 'r/card', '--from', 'src/styles.css', '--from', 'src/styles.css#[data-theme="dark"]', '--from', 'src/layout.config.ts');
  assert.match(said, /12 tokens/); assert.doesNotMatch(said, /note:/);
  const made = JSON.parse(readFileSync(join(dir, 'r/card/review.json'), 'utf8')).tokens;
  assert.deepEqual(made, JSON.parse(readFileSync(join(code, 'review.json'), 'utf8')).tokens, 'the review the feedback below was given on');
  const fb = join(code, 'card-r1.feedback.json'), css = readFileSync(join(dir, 'src/styles.css'), 'utf8'), ts = readFileSync(join(dir, 'src/layout.config.ts'), 'utf8'); // saved from the page in a browser
  assert.match(run('apply', fb, '--dry'), /7 to apply, 0 skipped/);
  assert.equal(readFileSync(join(dir, 'src/styles.css'), 'utf8'), css);
  assert.match(run('apply', fb), /7 applied, 0 skipped/);
  assert.deepEqual(changed(css, readFileSync(join(dir, 'src/styles.css'), 'utf8')), [
    '--brand: #3b5bdb;             /* buttons, links */ => --brand: #ff8800;             /* buttons, links */', '--radius: 0.5rem; => --radius: 1.25rem;',
    '--gap: 12px;   --pad: 1.25rem !important; => --gap: 18px;   --pad: 1.25rem !important;', '--font: "Inter", system-ui, sans-serif; => --font: Georgia, serif;', '--brand: oklch(70.4% 0.191 262); => --brand: oklch(82.4% 0.141 70);']);
  assert.deepEqual(changed(ts, readFileSync(join(dir, 'src/layout.config.ts'), 'utf8')), ['showBadge: false, => showBadge: true,', "cta: 'Add to basket', => cta: 'Get it, it\\'s yours',"]);
  assert.match(run('apply', fb), /0 applied, 0 skipped/, 'again changes nothing');
  // from the copied text alone, as when someone pastes the digest
  cpSync(join(code, 'src'), join(dir, 'src'), { recursive: true });
  writeFileSync(join(dir, 'pasted.txt'), JSON.parse(readFileSync(fb, 'utf8')).digest);
  assert.match(run('apply', 'pasted.txt'), /7 applied, 0 skipped/);
});

test('apply: other files stay out of it, and a token file keeps its formatting', () => {
  const dir = mkdtempSync(join(tmpdir(), 'apply-')), tokens = '{ "a": {"$type":"number", "$value": 1.50},\n\n   "b": {"$value":"#FFF","$type":"color"} }';
  writeFileSync(join(dir, 'theme.json'), tokens); writeFileSync(join(dir, 'latin.css'), Buffer.from(':root { --a: 1px } /* \xe9 */', 'latin1'));
  const to = (src, value) => ({ token: 'x', src, value }), r = applyToFiles({ review: 'r', options: {}, apply: { option: 'a', set: [to('theme.json#a', '2'), to('theme.json#b.$value', '#ff0000'), to('latin.css#--a', '2'), to('a.py#x', '1'), to('gone.css#--a', '1'), to('../x.css#--a', '1')] } }, { root: dir });
  assert.equal(readFileSync(join(dir, 'theme.json'), 'utf8'), tokens.replace('1.50', '2').replace('#FFF', '#F00'));
  assert.deepEqual(r.skipped.map((x) => x.why), ["not saved as UTF-8, so it can't be changed safely", 'not a kind of file this can write (JSON, Godot, CSS, SCSS, Less, JS, TS, design tokens): change it by hand', 'no such file', 'outside the project']);
});

test('the pick as CSS and as design tokens, which read back as the same values', async () => {
  const docs = ['card-r1.feedback.json', 'review.json'].map((f) => JSON.parse(readFileSync(join(code, f), 'utf8'))), app = async (id) => (await connections('to')).find((x) => x.id === id);
  const css = exportNotes(await app('css'), docs);
  assert.equal(css.file, 'card-r1.css');
  assert.match(css.text, /:root {\n {2}--brand: #ff8800;\n {2}--radius: 1\.25rem;\n {2}--gap: 18px;\n {2}--font: Georgia, serif;\n {2}--show-badge: 1;\n {2}--cta: "Get it, it's yours";\n}\n\[data-theme=dark\] {\n {2}--brand: #ffb454;\n}/);
  const t = await app('design-tokens'), objects = exportNotes(t, docs), text = exportNotes(t, docs, { options: { values: 'as text' } });
  assert.equal(objects.file, 'card-r1.tokens.json');
  assert.deepEqual(JSON.parse(objects.text).radius, { $type: 'dimension', $value: { value: 1.25, unit: 'rem' }, $description: 'Was 0.5rem.' });
  assert.deepEqual(JSON.parse(text.text).gap.$value, '18px');
  const back = (x) => Object.values(codeTokens(x.text, 'a.tokens.json')).map((v) => /=(\S+)/.exec(v)[1]);
  assert.deepEqual(back(objects), ['#ff8800', '1.25', '18', '#ffb454']);
  assert.deepEqual(back(text), back(objects));
  assert.match(objects.say.join(), /show-badge, cta/);
});
