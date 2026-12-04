import assert from 'node:assert/strict';
import { decodeTextBuffer, isTextFile } from '../src/lib/textEncoding.js';

let passed = 0;
function test(name, fn) {
  fn();
  passed += 1;
  console.log(`ok ${name}`);
}

const utf8 = new TextEncoder().encode('Привет, мир!');
const cp1251 = Uint8Array.from([0xcf, 0xf0, 0xe8, 0xe2, 0xe5, 0xf2, 0x2c, 0x20, 0xec, 0xe8, 0xf0]);
const utf16le = Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from('Привет', 'utf16le')]);
const utf16leBody = Buffer.from('Привет', 'utf16le');
const utf16beBody = Buffer.alloc(utf16leBody.length);
for (let i = 0; i < utf16leBody.length; i += 2) {
  utf16beBody[i] = utf16leBody[i + 1];
  utf16beBody[i + 1] = utf16leBody[i];
}
const utf16be = Buffer.concat([Buffer.from([0xfe, 0xff]), utf16beBody]);
const utf16leNoBom = Buffer.from('Hello world', 'utf16le');
const utf8Bom = Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from('Текст')]);

test('UTF-8 без BOM', () => {
  const decoded = decodeTextBuffer(utf8);
  assert.equal(decoded.text, 'Привет, мир!');
  assert.equal(decoded.encoding, 'UTF-8');
});

test('UTF-8 с BOM', () => {
  assert.equal(decodeTextBuffer(utf8Bom).text, 'Текст');
});

test('Windows-1251 fallback', () => {
  const decoded = decodeTextBuffer(cp1251);
  assert.equal(decoded.text, 'Привет, мир');
  assert.equal(decoded.encoding, 'Windows-1251');
});

test('UTF-16 LE с BOM', () => {
  assert.equal(decodeTextBuffer(utf16le).text, 'Привет');
});

test('UTF-16 BE с BOM', () => {
  assert.equal(decodeTextBuffer(utf16be).text, 'Привет');
});

test('UTF-16 LE без BOM', () => {
  assert.equal(decodeTextBuffer(utf16leNoBom).text, 'Hello world');
});

test('пустой файл', () => {
  assert.deepEqual(decodeTextBuffer(new Uint8Array()), { text: '', encoding: 'UTF-8' });
});

test('определение текстовых файлов', () => {
  assert.equal(isTextFile({ name: 'report.txt' }), true);
  assert.equal(isTextFile({ name: 'data.csv', type: 'text/csv' }), true);
  assert.equal(isTextFile({ name: 'readme.md' }), true);
  assert.equal(isTextFile({ name: 'photo.png', type: 'image/png' }), false);
  assert.equal(isTextFile({ name: 'doc.pdf', type: 'application/pdf' }), false);
});

console.log(`\n${passed} tests passed`);
