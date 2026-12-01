#!/usr/bin/env node
/**
 * Скриншот мобильного интерфейса через Chrome DevTools Protocol.
 *
 *   node scripts/mobile-screenshot.mjs <url> <out.png> [width] [height] [dark]
 */
import { spawn } from 'node:child_process';
import { writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import WebSocket from 'ws';

const [url, out, widthArg = '390', heightArg = '844', darkArg = ''] = process.argv.slice(2);
if (!url || !out) {
  console.error('Usage: node scripts/mobile-screenshot.mjs <url> <out.png> [width] [height] [dark]');
  process.exit(1);
}
const width = Number(widthArg);
const height = Number(heightArg);
const dark = darkArg === 'dark';

const chrome = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const port = 9333;
const profile = mkdtempSync(join(tmpdir(), 'kanban-chrome-'));

const proc = spawn(
  chrome,
  [
    '--headless=new',
    '--disable-gpu',
    '--hide-scrollbars',
    `--remote-debugging-port=${port}`,
    `--user-data-dir=${profile}`,
    '--no-first-run',
    '--no-default-browser-check',
    'about:blank',
  ],
  { stdio: 'ignore' },
);

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function getJson(path, options) {
  for (let attempt = 0; attempt < 50; attempt += 1) {
    try {
      const response = await fetch(`http://127.0.0.1:${port}${path}`, options);
      if (response.ok) return response.json();
    } catch {
      // Chrome ещё стартует
    }
    await sleep(150);
  }
  throw new Error('Chrome DevTools не отвечает');
}

const target = await getJson('/json/new?about:blank', { method: 'PUT' });
const socket = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((resolve, reject) => {
  socket.once('open', resolve);
  socket.once('error', reject);
});

let nextId = 0;
const pending = new Map();
socket.on('message', (raw) => {
  const message = JSON.parse(raw.toString());
  if (message.id && pending.has(message.id)) {
    const { resolve, reject } = pending.get(message.id);
    pending.delete(message.id);
    if (message.error) reject(new Error(message.error.message));
    else resolve(message.result);
  }
});

function send(method, params = {}) {
  const id = ++nextId;
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject });
    socket.send(JSON.stringify({ id, method, params }));
  });
}

await send('Page.enable');
await send('Runtime.enable');
await send('Emulation.setDeviceMetricsOverride', {
  width,
  height,
  deviceScaleFactor: 2,
  mobile: true,
  screenWidth: width,
  screenHeight: height,
});
await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
if (dark) {
  await send('Emulation.setEmulatedMedia', {
    features: [{ name: 'prefers-color-scheme', value: 'dark' }],
  });
}

await send('Page.navigate', { url });
await sleep(3500);

const metrics = await send('Runtime.evaluate', {
  expression:
    'JSON.stringify({innerWidth:window.innerWidth,innerHeight:window.innerHeight,scrollWidth:document.documentElement.scrollWidth,bodyWidth:document.body.scrollWidth,dpr:window.devicePixelRatio,htmlClass:document.documentElement.className,previewTheme:document.documentElement.dataset.previewTheme,bodyBg:getComputedStyle(document.body).backgroundColor})',
  returnByValue: true,
});
console.log('viewport', metrics.result.value);

if (process.env.MOBILE_EVAL) {
  const evaluated = await send('Runtime.evaluate', {
    expression: process.env.MOBILE_EVAL,
    returnByValue: true,
  });
  console.log('eval', evaluated.result.value);
}

const shot = await send('Page.captureScreenshot', {
  format: 'png',
  fromSurface: true,
  captureBeyondViewport: false,
});
writeFileSync(out, Buffer.from(shot.data, 'base64'));
console.log(`saved ${out}`);

socket.close();
proc.kill();
process.exit(0);
