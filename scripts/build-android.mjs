#!/usr/bin/env node
/**
 * Сборка Android-приложения «Мой Канбан».
 *
 *   node scripts/build-android.mjs          → release APK
 *   node scripts/build-android.mjs --aab    → release AAB для Google Play
 *   node scripts/build-android.mjs --debug  → debug APK (без подписи)
 *
 * Требуется JDK 21 и Android SDK (platform 35+, build-tools 35+).
 * Пути можно задать через JAVA_HOME / ANDROID_HOME.
 */
import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

const root = process.cwd();
const androidDir = join(root, 'android');
const isWindows = process.platform === 'win32';
// На машине разработчика может быть установлен Gradle без wrapper-загрузки
// (в РФ services.gradle.org иногда недоступен из Java). В CI используется wrapper.
const localGradle = process.env.GRADLE_HOME
  ? join(process.env.GRADLE_HOME, 'bin', isWindows ? 'gradle.bat' : 'gradle')
  : isWindows
    ? [
        join(root, 'tools', 'gradle', 'bin', 'gradle.bat'),
        'C:\\Gradle\\gradle-8.11.1\\bin\\gradle.bat',
      ].find((path) => existsSync(path))
    : null;
const wantAab = process.argv.includes('--aab');
const wantDebug = process.argv.includes('--debug');
const task = wantDebug ? 'assembleDebug' : wantAab ? 'bundleRelease' : 'assembleRelease';

const defaultJava = 'C:\\Program Files\\Android\\openjdk\\jdk-21.0.8';
const defaultSdk = 'C:\\Program Files (x86)\\Android\\android-sdk';
const javaHome = process.env.JAVA_HOME || (isWindows && existsSync(defaultJava) ? defaultJava : '');
const androidHome =
  process.env.ANDROID_HOME || process.env.ANDROID_SDK_ROOT || (isWindows && existsSync(defaultSdk) ? defaultSdk : '');

if (!javaHome || !existsSync(join(javaHome, 'bin', isWindows ? 'java.exe' : 'java'))) {
  console.error('Не найден JDK 21. Укажите JAVA_HOME.');
  process.exit(1);
}
if (!androidHome || !existsSync(androidHome)) {
  console.error('Не найден Android SDK. Укажите ANDROID_HOME.');
  process.exit(1);
}
const gradleCommand = localGradle || join(androidDir, isWindows ? 'gradlew.bat' : 'gradlew');
if (!existsSync(gradleCommand)) {
  console.error('Нет android-проекта. Сначала выполните: npx cap add android');
  process.exit(1);
}

console.log(`→ Сборка ${task}`);
console.log(`  JAVA_HOME:    ${javaHome}`);
console.log(`  ANDROID_HOME: ${androidHome}`);

const result = spawnSync(gradleCommand, [task], {
  cwd: androidDir,
  stdio: 'inherit',
  shell: isWindows,
  env: {
    ...process.env,
    JAVA_HOME: javaHome,
    ANDROID_HOME: androidHome,
    ANDROID_SDK_ROOT: androidHome,
  },
});

if (result.status !== 0) process.exit(result.status || 1);

const version = (() => {
  try {
    const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
    return pkg.version && pkg.version !== '0.0.0' ? pkg.version : '1.0.0';
  } catch {
    return '1.0.0';
  }
})();

const source = wantAab
  ? join(androidDir, 'app', 'build', 'outputs', 'bundle', 'release', 'app-release.aab')
  : join(
      androidDir,
      'app',
      'build',
      'outputs',
      'apk',
      wantDebug ? 'debug' : 'release',
      wantDebug ? 'app-debug.apk' : 'app-release.apk',
    );

if (!existsSync(source)) {
  console.error(`Не найден артефакт: ${source}`);
  process.exit(1);
}

const outDir = join(root, 'artifacts');
mkdirSync(outDir, { recursive: true });
const ext = wantAab ? 'aab' : 'apk';
const suffix = wantDebug ? '-debug' : '';
const target = join(outDir, `kanban-${version}${suffix}.${ext}`);
copyFileSync(source, target);
const size = (statSync(target).size / (1024 * 1024)).toFixed(1);
console.log(`\n✓ Готово: ${target} (${size} МБ)`);
