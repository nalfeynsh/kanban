/**
 * bpmnImport.js — разбор BPMN 2.0 XML в объекты командной доски.
 *
 * Поддерживаются старт/конец, промежуточные события, задачи, пользовательские
 * и сервисные задачи, развилки, подпроцессы, данные, комментарии, пулы,
 * дорожки, sequenceFlow и messageFlow. Неизвестные элементы пропускаются
 * с предупреждением.
 */

const NODE_MAP = {
  startEvent: { bpmnType: 'start', width: 84, height: 84 },
  endEvent: { bpmnType: 'end', width: 84, height: 84 },
  intermediateThrowEvent: { bpmnType: 'intermediate', width: 84, height: 84 },
  intermediateCatchEvent: { bpmnType: 'intermediate', width: 84, height: 84 },
  task: { bpmnType: 'task', width: 190, height: 92 },
  userTask: { bpmnType: 'userTask', width: 190, height: 92 },
  serviceTask: { bpmnType: 'serviceTask', width: 190, height: 92 },
  manualTask: { bpmnType: 'task', width: 190, height: 92 },
  scriptTask: { bpmnType: 'task', width: 190, height: 92 },
  sendTask: { bpmnType: 'task', width: 190, height: 92 },
  receiveTask: { bpmnType: 'task', width: 190, height: 92 },
  businessRuleTask: { bpmnType: 'task', width: 190, height: 92 },
  exclusiveGateway: { bpmnType: 'gatewayX', width: 116, height: 116 },
  parallelGateway: { bpmnType: 'gatewayPlus', width: 116, height: 116 },
  inclusiveGateway: { bpmnType: 'gatewayO', width: 116, height: 116 },
  subProcess: { bpmnType: 'subprocess', width: 200, height: 100 },
  dataObjectReference: { bpmnType: 'dataObject', width: 120, height: 100 },
  textAnnotation: { bpmnType: 'annotation', width: 190, height: 76 },
};

const UNSUPPORTED = new Set([
  'boundaryEvent',
  'callActivity',
  'eventBasedGateway',
  'complexGateway',
  'choreographyTask',
  'transaction',
  'adHocSubProcess',
]);

function attr(element, name) {
  return element?.getAttribute?.(name) || '';
}

function localName(element) {
  return element?.localName || element?.nodeName?.split(':').pop() || '';
}

function firstByLocal(element, name) {
  return Array.from(element?.childNodes || []).find((child) => localName(child) === name) || null;
}

function elementsByLocal(doc, name) {
  return Array.from(doc.getElementsByTagName('*')).filter((element) => localName(element) === name);
}

function nodeLabel(element, bpmnType) {
  const name = attr(element, 'name').trim();
  if (name) return name;
  if (bpmnType === 'annotation') {
    const text = firstByLocal(element, 'text');
    return String(text?.textContent || '').trim();
  }
  return '';
}

function readBounds(shape) {
  const bounds = firstByLocal(shape, 'Bounds');
  if (!bounds) return null;
  const x = Number(attr(bounds, 'x'));
  const y = Number(attr(bounds, 'y'));
  const width = Number(attr(bounds, 'width'));
  const height = Number(attr(bounds, 'height'));
  if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
  return {
    x,
    y,
    width: Number.isFinite(width) && width > 0 ? width : null,
    height: Number.isFinite(height) && height > 0 ? height : null,
  };
}

function readShapeMap(doc) {
  const map = new Map();
  elementsByLocal(doc, 'BPMNShape').forEach((shape) => {
    const ref = attr(shape, 'bpmnElement');
    const bounds = readBounds(shape);
    if (ref && bounds) map.set(ref, bounds);
  });
  return map;
}

function makeDraft(counter, sourceId, type, data, bounds, fallback) {
  const width = bounds?.width || fallback.width;
  const height = bounds?.height || fallback.height;
  return {
    clientId: `bpmn-import-${counter.value++}`,
    sourceId,
    type,
    data,
    x: bounds?.x ?? 0,
    y: bounds?.y ?? 0,
    width,
    height,
  };
}

/**
 * @param {string} xml
 * @param {{fileName?: string}} options
 * @returns {{
 *   name: string,
 *   objects: Array<object>,
 *   connectors: Array<object>,
 *   warnings: Array<{level: 'warning'|'error', message: string}>,
 *   stats: {pools:number, lanes:number, nodes:number, flows:number}
 * }}
 */
export function parseBpmnXml(xml, { fileName = 'diagram.bpmn' } = {}) {
  if (typeof DOMParser === 'undefined') {
    throw new Error('DOMParser недоступен в этом окружении');
  }
  const doc = new DOMParser().parseFromString(String(xml || ''), 'application/xml');
  const parserError = doc.getElementsByTagName('parsererror')[0];
  if (parserError) {
    throw new Error(`Некорректный BPMN XML: ${parserError.textContent?.slice(0, 180) || 'ошибка разбора'}`);
  }

  const warnings = [];
  const shapes = readShapeMap(doc);
  const counter = { value: 1 };
  const objects = [];
  const sourceToDraft = new Map();
  let layoutIndex = 0;

  const addDraft = (draft) => {
    objects.push(draft);
    sourceToDraft.set(draft.sourceId, draft);
    return draft;
  };

  // Пулы и дорожки нужны раньше узлов, чтобы z-order был правильным.
  const participants = elementsByLocal(doc, 'participant');
  participants.forEach((participant) => {
    const sourceId = attr(participant, 'id');
    if (!sourceId) return;
    const bounds = shapes.get(sourceId) || {
      x: 80,
      y: 80 + layoutIndex * 220,
      width: 760,
      height: 380,
    };
    layoutIndex += 1;
    addDraft(
      makeDraft(counter, sourceId, 'bpmn', {
        bpmnType: 'pool',
        text: attr(participant, 'name') || 'Пул',
      }, bounds, { width: 760, height: 380 }),
    );
  });

  const lanes = elementsByLocal(doc, 'lane');
  lanes.forEach((lane) => {
    const sourceId = attr(lane, 'id');
    if (!sourceId) return;
    const bounds = shapes.get(sourceId) || {
      x: 120,
      y: 120 + layoutIndex * 170,
      width: 700,
      height: 160,
    };
    layoutIndex += 1;
    addDraft(
      makeDraft(counter, sourceId, 'bpmn', {
        bpmnType: 'lane',
        text: attr(lane, 'name') || 'Дорожка',
      }, bounds, { width: 700, height: 160 }),
    );
  });

  const unsupportedFound = new Set();
  const flowNodes = [];
  Array.from(doc.getElementsByTagName('*')).forEach((element) => {
    const local = localName(element);
    const spec = NODE_MAP[local];
    if (spec) {
      flowNodes.push({ element, spec, local });
    } else if (UNSUPPORTED.has(local) && !unsupportedFound.has(local)) {
      unsupportedFound.add(local);
      warnings.push({
        level: 'warning',
        message: `Элемент ${local} пока не поддерживается и пропущен.`,
      });
    }
  });

  flowNodes.forEach(({ element, spec, local }) => {
    const sourceId = attr(element, 'id');
    if (!sourceId) return;
    const bounds = shapes.get(sourceId) || {
      x: 80 + (layoutIndex % 4) * 250,
      y: 80 + Math.floor(layoutIndex / 4) * 150,
      width: spec.width,
      height: spec.height,
    };
    if (!shapes.has(sourceId)) {
      warnings.push({
        level: 'warning',
        message: `У элемента «${nodeLabel(element, spec.bpmnType) || local}» нет BPMN DI-координат — размещён автоматически.`,
      });
    }
    layoutIndex += 1;
    addDraft(
      makeDraft(counter, sourceId, 'bpmn', {
        bpmnType: spec.bpmnType,
        text: nodeLabel(element, spec.bpmnType),
      }, bounds, spec),
    );
  });

  // Если у диаграммы отрицательные координаты, сдвигаем всё в видимую область.
  if (objects.length > 0) {
    const minX = Math.min(...objects.map((item) => item.x));
    const minY = Math.min(...objects.map((item) => item.y));
    const dx = 80 - minX;
    const dy = 80 - minY;
    if (Math.abs(dx) > 1 || Math.abs(dy) > 1) {
      objects.forEach((item) => {
        item.x += dx;
        item.y += dy;
      });
    }
  }

  const connectors = [];
  const addFlow = (flow, kind) => {
    const sourceRef = attr(flow, 'sourceRef');
    const targetRef = attr(flow, 'targetRef');
    const from = sourceToDraft.get(sourceRef);
    const to = sourceToDraft.get(targetRef);
    if (!from || !to) {
      warnings.push({
        level: 'warning',
        message: `${kind === 'messageFlow' ? 'MessageFlow' : 'SequenceFlow'} «${attr(flow, 'name') || attr(flow, 'id')}» пропущен: не найдены начало или конец.`,
      });
      return;
    }
    if (from.data.bpmnType === 'pool' || from.data.bpmnType === 'lane'
      || to.data.bpmnType === 'pool' || to.data.bpmnType === 'lane') {
      warnings.push({
        level: 'warning',
        message: `Поток «${attr(flow, 'name') || attr(flow, 'id')}» соединяет пул/дорожку и пропущен.`,
      });
      return;
    }
    connectors.push({
      clientId: `bpmn-import-flow-${connectors.length + 1}`,
      sourceRef,
      targetRef,
      data: {
        from: from.clientId,
        to: to.clientId,
        label: attr(flow, 'name') || '',
        variant: 'bpmn',
      },
    });
  };
  elementsByLocal(doc, 'sequenceFlow').forEach((flow) => addFlow(flow, 'sequenceFlow'));
  elementsByLocal(doc, 'messageFlow').forEach((flow) => addFlow(flow, 'messageFlow'));

  const documentation = elementsByLocal(doc, 'documentation')[0]?.textContent?.trim();
  const participantName = participants.map((item) => attr(item, 'name')).find(Boolean);
  const name = documentation || participantName || fileName.replace(/\.(bpmn|xml)$/i, '') || 'BPMN-диаграмма';

  return {
    name,
    objects,
    connectors,
    warnings,
    stats: {
      pools: participants.length,
      lanes: lanes.length,
      nodes: objects.filter((item) => !['pool', 'lane'].includes(item.data.bpmnType)).length,
      flows: connectors.length,
    },
  };
}
