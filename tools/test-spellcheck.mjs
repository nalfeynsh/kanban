import assert from 'node:assert/strict';
import { normalizeSpellWord } from '../src/lib/spellcheckWord.js';

let passed = 0;
function test(name, fn) {
  fn();
  passed += 1;
  console.log(`ok ${name}`);
}

test('снимает кавычки и знаки по краям', () => {
  assert.equal(normalizeSpellWord('«Слово»'), 'слово');
  assert.equal(normalizeSpellWord('Привет!'), 'привет');
  assert.equal(normalizeSpellWord('  Текст  '), 'текст');
});

test('сохраняет дефис и внутренние цифры', () => {
  assert.equal(normalizeSpellWord('веб-сайт'), 'веб-сайт');
  assert.equal(normalizeSpellWord('ГОСТ-2024'), 'гост-2024');
});

test('поддерживает латиницу и ё', () => {
  assert.equal(normalizeSpellWord('Hello'), 'hello');
  assert.equal(normalizeSpellWord('Ёлка'), 'ёлка');
});

test('числа и пустые значения не становятся словом', () => {
  assert.equal(normalizeSpellWord('12345'), '');
  assert.equal(normalizeSpellWord('...'), '');
  assert.equal(normalizeSpellWord(''), '');
});

console.log(`\n${passed} tests passed`);
