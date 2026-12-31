// The list of translations, and how a page looks lines up in it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { langsOf, makeSay, readWords, wordsTag } from '../tools/words.mjs';
import { windowWords } from '../tools/engines.mjs';
import { specPage } from '../tools/rounds.mjs';

const { names, lines } = readWords(readFileSync(new URL('../kit/words.txt', import.meta.url), 'utf8'));

test('every line is there in every language, with the same names, numbers and marks in it', () => {
  const all = Object.keys(lines.fr); assert.ok(all.length > 250);
  for (const l of Object.keys(names)) {
    assert.deepEqual(all.filter((k) => !lines[l][k]), [], l);
    for (const k of all) for (const re of [/\{\d#?\}/g, /‹\d›/g]) assert.deepEqual([...new Set((lines[l][k].match(re) || []).map((x) => x.replace('#', '')))].sort(), [...new Set((k.match(re) || []).map((x) => x.replace('#', '')))].sort(), `${l}: ${k}`);
  }
});
test('the same for the lines of the review window', () => {
  const { names: ns, lines: own } = windowWords();
  for (const l of Object.keys(ns)) for (const k of Object.keys(own.fr)) {
    assert.ok(own[l][k], `${l}: ${k}`);
    for (const re of [/\{\d#?\}/g, /‹\d›/g, /RK-ENGINE/g]) assert.deepEqual([...new Set((own[l][k].match(re) || []).map((x) => x.replace('#', '')))].sort(), [...new Set((k.match(re) || []).map((x) => x.replace('#', '')))].sort(), `${l}: ${k}`);
  }
});
test('a line, a line with names in it, several sentences', () => {
  const say = makeSay(lines.fr);
  assert.equal(say('Send feedback'), 'Envoyer les retours');
  assert.equal(say('Look at Red door'), 'Voir Red door');
  assert.equal(say('Stars say how close each one is. Names are hidden until you pick.'), "Les étoiles disent à quel point chacune s'en approche. Les noms sont cachés jusqu'à votre choix.");
  assert.equal(say('Keep 3'), 'Garder 3'); assert.equal(say('Keep the sparks'), 'Keep the sparks', 'a note is not a button');
  assert.equal(say('Round 2 is ready: your notes are in. Which 3 should we keep?'), 'Le tour 2 est prêt : vos notes sont prises en compte. Quelles 3 garder ?'.replace(/^.*\. /, say('Round 2 is ready: your notes are in.') + ' '));
  assert.equal(say('constructor'), 'constructor');
});
test('the questions the page maker writes are in every language', () => {
  const qs = [...readFileSync(new URL('../maker/page.js', import.meta.url), 'utf8').match(/const DEFAULT_Q = \{[\s\S]*?\};/)[0].matchAll(/'([^']+\?)'/g)].map((m) => m[1]); assert.ok(qs.length > 5);
  for (const l of Object.keys(names)) assert.deepEqual(qs.filter((q) => makeSay(lines[l])(q) === q), [], l);
});
test('a page asks for one language, a few or all, and carries only those', () => {
  assert.deepEqual(langsOf('fr', ['fr', 'es']), ['fr']); assert.deepEqual(langsOf(['en', 'fr']), ['fr']); assert.deepEqual(langsOf('all', ['fr', 'es']), ['fr', 'es']); assert.deepEqual(langsOf(), []);
  assert.equal(wordsTag({}), '');
  const page = specPage({ review: 'a', title: 'A', options: [] }, { kitTag: '<script>KIT</script>', words: { fr: lines.fr } });
  assert.match(page, /<html lang="fr">/); assert.ok(page.indexOf('id="rk-words"') < page.indexOf('KIT'));
  const plain = specPage({ review: 'a', title: 'A', options: [] }, { kitTag: '<script>KIT</script>' });
  assert.match(plain, /<html lang="en">/); assert.doesNotMatch(plain, /rk-words/);
});
