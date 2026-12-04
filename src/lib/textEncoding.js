const TEXT_EXTENSIONS = /\.(txt|log|csv|tsv|md|markdown|json|xml|ya?ml|ini|cfg|conf|sql|js|mjs|cjs|ts|tsx|jsx|css|html?)$/i;
const TEXT_MIME_TYPES = new Set([
  'application/json',
  'application/xml',
  'application/x-yaml',
  'application/yaml',
  'application/sql',
]);

/**
 * Можно ли показывать файл как обычный текст.
 * Расширение важнее MIME: браузеры часто отдают .txt как application/octet-stream.
 */
export function isTextFile(file) {
  const name = String(file?.name || '');
  const type = String(file?.type || '').toLowerCase();
  if (type.startsWith('text/')) return true;
  if (TEXT_MIME_TYPES.has(type)) return true;
  return TEXT_EXTENSIONS.test(name);
}

function hasBytes(bytes, prefix) {
  return prefix.every((value, index) => bytes[index] === value);
}

function decodeWith(label, bytes) {
  return new TextDecoder(label, { fatal: false }).decode(bytes).replace(/^\uFEFF/, '');
}

/**
 * Декодирует текстовый файл, не полагаясь на charset из HTTP-заголовка.
 * Порядок: BOM → UTF-8 → UTF-16 without BOM → Windows-1251 → ISO-8859-1.
 *
 * @param {ArrayBuffer|Uint8Array} input
 * @returns {{ text: string, encoding: string }}
 */
export function decodeTextBuffer(input) {
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
  if (bytes.length === 0) return { text: '', encoding: 'UTF-8' };

  if (hasBytes(bytes, [0xef, 0xbb, 0xbf])) {
    return { text: decodeWith('utf-8', bytes.subarray(3)), encoding: 'UTF-8 (BOM)' };
  }
  if (hasBytes(bytes, [0xff, 0xfe])) {
    return { text: decodeWith('utf-16le', bytes.subarray(2)), encoding: 'UTF-16 LE' };
  }
  if (hasBytes(bytes, [0xfe, 0xff])) {
    return { text: decodeWith('utf-16be', bytes.subarray(2)), encoding: 'UTF-16 BE' };
  }

  // UTF-16 без BOM: в ASCII-тексте половина байтов нулевая.
  // Проверяем до UTF-8: UTF-8-декодер считает NUL допустимым символом.
  const sampleLength = Math.min(bytes.length, 400);
  let evenZeros = 0;
  let oddZeros = 0;
  for (let i = 0; i < sampleLength; i += 1) {
    if (bytes[i] !== 0) continue;
    if (i % 2 === 0) evenZeros += 1;
    else oddZeros += 1;
  }
  if (oddZeros > sampleLength * 0.25 && evenZeros < sampleLength * 0.05) {
    return { text: decodeWith('utf-16le', bytes), encoding: 'UTF-16 LE' };
  }
  if (evenZeros > sampleLength * 0.25 && oddZeros < sampleLength * 0.05) {
    return { text: decodeWith('utf-16be', bytes), encoding: 'UTF-16 BE' };
  }

  try {
    const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    return { text: text.replace(/^\uFEFF/, ''), encoding: 'UTF-8' };
  } catch {
    // Ниже — не-UTF-8 кодировки.
  }

  try {
    return { text: decodeWith('windows-1251', bytes), encoding: 'Windows-1251' };
  } catch {
    return { text: decodeWith('iso-8859-1', bytes), encoding: 'ISO-8859-1' };
  }
}
