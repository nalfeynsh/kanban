/**
 * Проверка BPMN-экспорта и импорта без браузера.
 * Запуск: node tools/test-bpmn-import.mjs
 */
import assert from 'node:assert/strict';
import { DOMParser } from '@xmldom/xmldom';
import { buildBpmnXml } from '../src/features/whiteboard/bpmnExport.js';
import { parseBpmnXml } from '../src/features/whiteboard/bpmnImport.js';

globalThis.DOMParser = DOMParser;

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

const objects = [
  {
    id: 'pool-1',
    type: 'bpmn',
    x: 80,
    y: 80,
    width: 760,
    height: 380,
    data: { bpmnType: 'pool', text: 'Процесс продаж' },
  },
  {
    id: 'lane-1',
    type: 'bpmn',
    x: 120,
    y: 120,
    width: 700,
    height: 160,
    data: { bpmnType: 'lane', text: 'Менеджер' },
  },
  {
    id: 'start-1',
    type: 'bpmn',
    x: 180,
    y: 150,
    width: 84,
    height: 84,
    data: { bpmnType: 'start', text: 'Заявка' },
  },
  {
    id: 'task-1',
    type: 'bpmn',
    x: 330,
    y: 145,
    width: 190,
    height: 92,
    data: { bpmnType: 'userTask', text: 'Проверить заявку' },
  },
  {
    id: 'end-1',
    type: 'bpmn',
    x: 590,
    y: 150,
    width: 84,
    height: 84,
    data: { bpmnType: 'end', text: 'Готово' },
  },
  {
    id: 'flow-1',
    type: 'connector',
    x: 0,
    y: 0,
    width: 1,
    height: 1,
    data: { from: 'start-1', to: 'task-1', label: '', variant: 'bpmn' },
  },
  {
    id: 'flow-2',
    type: 'connector',
    x: 0,
    y: 0,
    width: 1,
    height: 1,
    data: { from: 'task-1', to: 'end-1', label: '', variant: 'bpmn' },
  },
];

const { xml } = buildBpmnXml(objects, { name: 'Тестовый процесс' });
const parsed = parseBpmnXml(xml, { fileName: 'test.bpmn' });

test('BPMN XML содержит процессы и потоки', () => {
  assert.ok(xml.includes('<bpmn:process'));
  assert.equal((xml.match(/<bpmn:sequenceFlow/g) || []).length, 2);
});

test('импорт восстанавливает пул, дорожку и узлы', () => {
  assert.equal(parsed.stats.pools, 1);
  assert.equal(parsed.stats.lanes, 1);
  assert.equal(parsed.stats.nodes, 3);
  assert.equal(parsed.stats.flows, 2);
  assert.ok(parsed.objects.some((item) => item.data.bpmnType === 'userTask'));
  assert.ok(parsed.objects.some((item) => item.data.bpmnType === 'start'));
});

test('импорт сохраняет связи и координаты', () => {
  assert.equal(parsed.connectors.length, 2);
  assert.ok(parsed.connectors.every((item) => item.data.from && item.data.to));
  const task = parsed.objects.find((item) => item.data.bpmnType === 'userTask');
  assert.ok(task.x > 0 && task.y > 0);
});

test('некорректный XML даёт понятную ошибку', () => {
  assert.throws(() => parseBpmnXml('<not-bpmn>'), /BPMN|XML|разбор/i);
});

console.log(`\n${passed} tests passed`);
