import { Capacitor } from '@capacitor/core';

/**
 * Где живёт backend и API для мобильного приложения.
 *
 * В браузере приложение и Supabase-прокси находятся на одном домене,
 * поэтому относительные адреса (/auth, /rest, /api) работают как есть.
 * В собранном APK/IPA веб-ассеты лежат внутри WebView (https://localhost),
 * и относительные запросы уходили бы в никуда. Для нативной оболочки
 * все запросы идут на production-домен, где server.js проксирует Supabase.
 *
 * Переопределяется переменной VITE_APP_BASE_URL (например, на staging).
 */
function detectNative() {
  try {
    return Capacitor.isNativePlatform();
  } catch {
    return false;
  }
}

/** Настоящая оболочка Capacitor (есть нативные плагины и мост). */
export const HAS_CAPACITOR = detectNative();

/**
 * Лёгкая WebView-оболочка без Capacitor: те же ассеты, но нативные
 * плагины не подключены. Включается при сборке: VITE_FORCE_NATIVE=1.
 */
export const FORCED_NATIVE = import.meta.env.VITE_FORCE_NATIVE === '1';

export const IS_NATIVE = HAS_CAPACITOR || FORCED_NATIVE;

const configuredBase = String(import.meta.env.VITE_APP_BASE_URL || '').trim();

export const APP_BASE_URL = (
  configuredBase || (IS_NATIVE ? 'https://kanban.layero.app' : '')
).replace(/\/+$/, '');

/** Абсолютный адрес внутреннего API (spellcheck, календарь, LiveKit и т.п.). */
export function apiUrl(path) {
  if (!path) return APP_BASE_URL;
  if (/^https?:\/\//i.test(path)) return path;
  return `${APP_BASE_URL}${path.startsWith('/') ? '' : '/'}${path}`;
}

/** Абсолютный адрес страницы приложения (для ссылок, которые открывает система). */
export function appUrl(path = '/') {
  const base = APP_BASE_URL || (typeof window !== 'undefined' ? window.location.origin : '');
  return `${base}${path.startsWith('/') ? '' : '/'}${path}`;
}

/** Открыть ссылку во внешнем браузере (нативно) или в текущем окне (веб). */
export async function openExternal(url) {
  if (!url) return;
  if (HAS_CAPACITOR) {
    const { Browser } = await import('@capacitor/browser');
    await Browser.open({ url, presentationStyle: 'fullscreen' });
    return;
  }
  if (FORCED_NATIVE) {
    // Лёгкая оболочка перехватывает внешний URL в WebViewClient.
    window.location.assign(url);
    return;
  }
  const opened = window.open(url, '_blank', 'noopener,noreferrer');
  if (!opened) window.location.assign(url);
}

/** Версия мобильной оболочки — показывается в «Ещё». */
export const APP_VERSION = import.meta.env.VITE_APP_VERSION || '1.0.2';

