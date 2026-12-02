/**
 * Тесты перестановки блоков доски.
 * Запуск: node tools/test-columns.mjs
 */
import assert from 'node:assert/strict';
import { moveColumn } from '../src/lib/columns.js';

let passed = 0;
function test(name, fn) {
  try {
    fn();
    passed += 1;
    console.log(`ok ${name}`);
  } catch (error) {
    console.error(`FAIL ${name}`);
    throw error;
  }
}

const columns = [
  { id: 'todo', title: 'Сделать', position: 1 },
  { id: 'work', title: 'В работе', position: 2 },
  { id: 'test', title: 'На тестировании', position: 3 },
  { id: 'approve', title: 'На согласовании', position: 4 },
  { id: 'done', title: 'Готово', position: 5 },
];

test('блок перемещается вправо и позиции нормализуются', () => {
  const result = moveColumn(columns, 'work', 'approve');
  assert.deepEqual(result.map((item) => item.id), ['todo', 'test', 'approve', 'work', 'done']);
  assert.deepEqual(result.map((item) => item.position), [1, 2, 3, 4, 5]);
});

test('блок перемещается влево', () => {
  const result = moveColumn(columns, 'done', 'work');
  assert.deepEqual(result.map((item) => item.id), ['todo', 'done', 'work', 'test', 'approve']);
});

test('исходный массив не мутируется', () => {
  const before = columns.map((item) => item.id);
  moveColumn(columns, 'todo', 'done');
  assert.deepEqual(columns.map((item) => item.id), before);
});

test('неизвестный блок не меняет порядок', () => {
  assert.equal(moveColumn(columns, 'missing', 'done'), columns);
  assert.equal(moveColumn(columns, 'todo', 'todo'), columns);
});

console.log(`\n${passed} tests passed`);
