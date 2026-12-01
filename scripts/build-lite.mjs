#!/usr/bin/env node
/** Собирает лёгкий APK: отдельный web-бандл + native-android. */
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';

const root = process.cwd();
const vite = join(root, 'node_modules', 'vite', 'bin', 'vite.js');

const web = spawnSync(
  process.execPath,
  [vite, 'build', '--outDir', 'dist-native', '--emptyOutDir'],
  {
    stdio: 'inherit',
    cwd: root,
    env: {
      ...process.env,
      VITE_FORCE_NATIVE: '1',
      VITE_APP_BASE_URL: process.env.VITE_APP_BASE_URL || 'https://kanban.layero.app',
    },
  },
);
if (web.status !== 0) process.exit(web.status || 1);

const apk = spawnSync(process.execPath, [join(root, 'scripts', 'build-native-apk.mjs')], {
  stdio: 'inherit',
  cwd: root,
});
process.exit(apk.status || 0);
