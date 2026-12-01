#!/usr/bin/env node
/**
 * Сборка лёгкого APK «Мой Канбан» без Capacitor и Gradle.
 *
 * Требуется только Android SDK (aapt2, d8, zipalign, apksigner) и JDK.
 * Результат: artifacts/kanban-lite-1.0.0.apk
 */
import { spawnSync } from 'node:child_process';
import {
  cpSync,
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
} from 'node:fs';
import { join } from 'node:path';

const root = process.cwd();
const isWindows = process.platform === 'win32';
const sdk =
  process.env.ANDROID_HOME ||
  process.env.ANDROID_SDK_ROOT ||
  'C:\\Program Files (x86)\\Android\\android-sdk';
const javaHome =
  process.env.JAVA_HOME || 'C:\\Program Files\\Android\\openjdk\\jdk-21.0.8';
const buildTools = join(sdk, 'build-tools', '36.0.0');
const androidJar = join(sdk, 'platforms', 'android-35', 'android.jar');
const source = join(root, 'native-android');
const build = join(root, 'build-native');
const dist = join(root, 'dist-native');
const assets = join(source, 'assets', 'public');

const exe = (name) => join(buildTools, isWindows ? `${name}.exe` : name);
const bat = (name) => join(buildTools, isWindows ? `${name}.bat` : name);
const run = (command, args, label) => {
  console.log(`→ ${label}`);
  const env = { ...process.env, JAVA_HOME: javaHome, ANDROID_HOME: sdk };
  let result;
  if (isWindows && command.toLowerCase().endsWith('.bat')) {
    // cmd.exe нужен для .bat; пути с пробелами обязательно в кавычках.
    const quoted = args.map((arg) => `"${arg}"`).join(' ');
    result = spawnSync(`"${command}" ${quoted}`, {
      stdio: 'inherit',
      cwd: root,
      env,
      shell: true,
    });
  } else {
    result = spawnSync(command, args, { stdio: 'inherit', cwd: root, env });
  }
  if (result.status !== 0) process.exit(result.status || 1);
};

const commandExists = (path) => existsSync(path);
if (!commandExists(androidJar)) {
  console.error(`Не найден android.jar: ${androidJar}`);
  process.exit(1);
}
if (!commandExists(join(buildTools, 'aapt2.exe'))) {
  console.error(`Не найдены build-tools 36.0.0: ${buildTools}`);
  process.exit(1);
}
if (!existsSync(join(dist, 'index.html'))) {
  console.error('Нет dist-native. Соберите: VITE_FORCE_NATIVE=1 vite build --outDir dist-native');
  process.exit(1);
}

rmSync(build, { recursive: true, force: true });
mkdirSync(join(build, 'gen'), { recursive: true });
mkdirSync(join(build, 'classes'), { recursive: true });
mkdirSync(join(build, 'dex'), { recursive: true });
mkdirSync(join(root, 'artifacts'), { recursive: true });

// Ассеты WebView: dist-native → native-android/assets/public
rmSync(assets, { recursive: true, force: true });
cpSync(dist, assets, { recursive: true });

run(
  exe('aapt2'),
  ['compile', '--dir', join(source, 'res'), '-o', join(build, 'res.zip')],
  'aapt2 compile',
);

run(
  exe('aapt2'),
  [
    'link',
    '-o',
    join(build, 'app-unsigned.apk'),
    '-I',
    androidJar,
    '--manifest',
    join(source, 'AndroidManifest.xml'),
    '-R',
    join(build, 'res.zip'),
    '-A',
    join(source, 'assets'),
    '--java',
    join(build, 'gen'),
    '--auto-add-overlay',
  ],
  'aapt2 link',
);

const normalizedApk = join(build, 'app-normalized.apk');
run(
  process.env.PYTHON || 'python',
  [join(root, 'scripts', 'normalize-apk-assets.py'), join(build, 'app-unsigned.apk'), normalizedApk],
  'нормализация путей ассетов',
);

const rJava = join(build, 'gen', 'app', 'layero', 'kanban', 'mobile', 'R.java');
if (!existsSync(rJava)) {
  console.error('aapt2 не сгенерировал R.java');
  process.exit(1);
}

run(
  join(javaHome, 'bin', isWindows ? 'javac.exe' : 'javac'),
  [
    '-source',
    '8',
    '-target',
    '8',
    '-encoding',
    'UTF-8',
    '-classpath',
    androidJar,
    '-bootclasspath',
    androidJar,
    '-d',
    join(build, 'classes'),
    rJava,
    join(source, 'java', 'app', 'layero', 'kanban', 'mobile', 'MainActivity.java'),
  ],
  'javac MainActivity',
);

const classFiles = [];
const walk = (dir) => {
  for (const item of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, item.name);
    if (item.isDirectory()) walk(full);
    else if (item.name.endsWith('.class')) classFiles.push(full);
  }
};
walk(join(build, 'classes'));

run(
  bat('d8'),
  [
    '--lib',
    androidJar,
    '--min-api',
    '23',
    '--output',
    join(build, 'dex'),
    ...classFiles,
  ],
  'd8 dex',
);

if (!existsSync(join(build, 'dex', 'classes.dex'))) {
  console.error('d8 не создал classes.dex');
  process.exit(1);
}

// Добавляем classes.dex в APK (jar умеет обновлять zip без перепаковки ресурсов).
run(
  join(javaHome, 'bin', isWindows ? 'jar.exe' : 'jar'),
  ['uf', normalizedApk, '-C', join(build, 'dex'), 'classes.dex'],
  'добавление classes.dex',
);

run(
  exe('zipalign'),
  ['-f', '4', normalizedApk, join(build, 'app-aligned.apk')],
  'zipalign',
);

const keystoreProps = Object.fromEntries(
  readFileSync(join(root, 'android', 'keystore.properties'), 'utf8')
    .split(/\r?\n/)
    .filter((line) => line.includes('='))
    .map((line) => {
      const index = line.indexOf('=');
      return [line.slice(0, index).trim(), line.slice(index + 1).trim()];
    }),
);

const signedApk = join(root, 'artifacts', 'kanban-lite-1.0.0.apk');
run(
  bat('apksigner'),
  [
    'sign',
    '--ks',
    join(root, 'android', 'app', 'kanban-release.keystore'),
    '--ks-key-alias',
    keystoreProps.keyAlias || 'kanban',
    '--ks-pass',
    `pass:${keystoreProps.storePassword}`,
    '--key-pass',
    `pass:${keystoreProps.keyPassword || keystoreProps.storePassword}`,
    '--v1-signing-enabled',
    'true',
    '--v2-signing-enabled',
    'true',
    '--v3-signing-enabled',
    'true',
    '--out',
    signedApk,
    join(build, 'app-aligned.apk'),
  ],
  'apksigner sign',
);

run(bat('apksigner'), ['verify', '-v', signedApk], 'apksigner verify');

const size = (statSync(signedApk).size / (1024 * 1024)).toFixed(2);
console.log(`\n✓ Готово: ${signedApk} (${size} МБ)`);
